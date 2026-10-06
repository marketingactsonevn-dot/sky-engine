"""
Phông nền — bốn thanh trượt của panel Background, và ĐÂY LÀ LẦN ĐẦU CHÚNG ĐỔI MỘT PIXEL NÀO.

=================================================================================================
VÌ SAO FILE NÀY TỒN TẠI
=================================================================================================
`params.BackgroundParams` khai bốn trường `clean_backdrop / unify_lighting / debanding / blur`
từ đầu, UI có đủ bốn thanh trượt, preset lưu đủ bốn số — mà `pipeline.apply()` KHÔNG hề gọi tên
chúng. Đo được: đặt cả bốn về 100 rồi so với preset rỗng cho `max|Δ| = 0.000000`, và file JPEG
mã hoá ra GIỐNG NHAU TỪNG BYTE. Cùng một kiểu hỏng "khai báo nhưng không ai đọc" như
`skin.texture_preset` và như 24 thanh HSL từng bị `writeParam` ghi vào hư không.

Bốn thanh này giải bốn bài toán KHÁC NHAU của cùng một tấm phông studio, nên chúng là bốn thuật
toán khác nhau chứ không phải bốn mức của một thuật toán:

    clean_backdrop   phông giấy/vải có NẾP GẤP, ĐƯỜNG NỐI, VẾT XƯỚC. Phải xoá chúng mà KHÔNG
                     xoá dải sáng-tối cố ý (đèn đánh một bên thì phông PHẢI tối dần sang bên kia
                     — đó là ánh sáng, không phải lỗi).
    unify_lighting   ngược lại: khi người thao tác muốn chính cái dải đó biến mất.
    debanding        dải chuyển màu mượt bị lượng tử hoá 8-bit thành các vòng đồng mức.
    blur             giả lập khẩu độ mở — cần tách chủ thể / hậu cảnh.

THANH THỨ NĂM, THÊM 04/09: `shadow_backdrop` — cái BÓNG NGƯỜI hắt lên phông. Nó không thuộc bốn
bài trên vì nó không phải khuyết tật của tấm phông, nó là hình chiếu của chính người mẫu; và nó
không giải bằng mặt đa thức của `clean`/`unify` mà bằng một mô-đun riêng, `backdrop_shadow.py`.
Hai thanh kia cũng có lợi từ nó: chúng khớp mặt đa thức trên chính vùng nền, mà một cái bóng phủ
7–12% diện tích nền kéo tụt mặt ấy — nên nó chạy TRƯỚC cả hai. Xem thứ tự trong `apply()`.

=================================================================================================
MASK LẤY TỪ ĐÂU — VÀ VÌ SAO PHẢI CHẠY LẠI SEGMENTER
=================================================================================================
`segment.py` đã giải xong ba việc khó: hợp đồng độ phân giải (model LUÔN chạy ở lưới 512 cố định,
hệ số guided filter LUÔN tính ở lưới 1024 cố định), tinh chỉnh biên bám cạnh thật, và luật "hỏng
thì lùi, không bao giờ ném". File này KHÔNG dựng lại thứ nào trong ba thứ đó — nó gọi thẳng
`segment._fit_long_edge`, `segment._as_u8_rgb`, `segment._get_segmenter`, `segment._refine`.

Nhưng nó KHÔNG dùng được `segment.SkinField`, và lý do là một con số:

    selfie_multiclass có 6 lớp   0 nền · 1 tóc · 2 da-người · 3 da-mặt · 4 QUẦN ÁO · 5 khác
    `SkinField` chỉ giữ 3 lớp    tóc · da-người · da-mặt

Sáu mặt phẳng là một softmax nên `nền = 1 − (tóc+da+mặt+quần áo+khác)`. Bỏ lớp `clothes` đi thì
áo của mẫu bị tính là NỀN. Đo trên bốn ảnh mẫu, diện tích lớp `clothes` (ngưỡng 0.5):

        ảnh 1: 0.0000    ảnh 2: 0.2789    ảnh 3: 0.0361    ảnh 4: 0.3532

Ảnh 2 và ảnh 4 là ảnh bán thân mặc áo tối: hơn MỘT PHẦN BA khung hình. Lấy `1 − (mặt+da+tóc)`
làm mask nền thì thanh Background Blur sẽ làm mờ chính cái áo của mẫu — không phải "hơi lệch",
mà là hỏng hoàn toàn ở đúng kiểu ảnh mà panel này phục vụ.

`faceparse.py` (EasyPortrait 1024) KHÔNG thay được: 8 lớp của nó là `nền · da · 2 mày · 2 mắt ·
môi · răng`, tức "nền" ở đó nghĩa là "mọi thứ không phải mặt" — tóc và áo nằm trong nền. Nó là
bộ phân vùng KHUÔN MẶT, không phải bộ tách người khỏi hậu cảnh. Dùng nhầm là mờ luôn cả tóc.

Nên: file này chạy MediaPipe thêm một lần (đo 129–141 ms) để lấy mặt phẳng `BACKGROUND`, qua
CHÍNH instance segmenter mà `segment.py` đã nạp — không nạp thêm model, không dựng thêm đồ thị,
không thêm một lưới làm việc thứ ba. Chi phí đó thuộc loại "một lần mỗi ảnh" và phải nằm trong
cache của `Session`, y hệt `segment.segment()`. Nếu sau này `SkinField` mang thêm mặt phẳng nền
thì `measure()` nhận nó qua `getattr` và lần chạy thứ hai biến mất — xem `_bg_plane_from`.

=================================================================================================
NỐI VÀO `pipeline.apply()` — dành cho người sở hữu file đó
=================================================================================================
    if background.touched(params.background):
        out = background.apply(out, params.background, backdrop=bd, alpha=bg_alpha)

`bd` là một `Backdrop` do `Session` giữ (`background.measure(self.bgr)`, lười, ~138 ms một lần),
`bg_alpha` là `background.alpha_for(img, bd)` cache theo KHỔ RENDER (17 ms ở 1600px, 94–110 ms ở
khổ xuất). Không truyền gì thì hàm tự lo, đúng nhưng trả lại toàn bộ chi phí đó MỖI lần kéo.

CHỖ NỐI: sau bước MÀU, TRƯỚC vòng lặp khuôn mặt.
  * Sau màu vì bốn thanh này làm việc trên phông ĐÃ chỉnh màu — đó là tấm phông người dùng nhìn.
  * Trước vòng lặp mặt vì bước 11 (`reshape`, MLS warp) DỜI biên chủ thể; alpha đo trên ảnh chưa
    warp mà đem ghép sau warp thì lệch đúng ở quai hàm. Chạy trước thì warp lấy mẫu trên hậu
    cảnh đã xử lý, và đó là thứ tự đúng.
  * `Backdrop` độc lập độ phân giải (lưới 512 cố định) nên MỘT cái dùng chung cho preview và
    export, giống hệt `SkinField`.
  * PHẢI chạy CẢ KHI `faces` rỗng. Phông nền không cần biết trong ảnh có ai — đúng lập luận mà
    `pipeline.apply()` đã dùng cho bước màu và bước hình học ở nhánh `if not faces`.
  * Đầu ra CHƯA clip, đúng quy ước "clip MỘT LẦN DUY NHẤT" ở bước 12. `unify_lighting` có thể
    đẩy giá trị lên trên 1.0 (hệ số nhân tới 4×) — đó là hành vi mong muốn, và bước 12 xử lý.

=================================================================================================
BỐN THUẬT TOÁN, VÀ VÌ SAO LÀ CHÚNG
=================================================================================================

1. CLEAN BACKDROP — TÁCH "ÁNH SÁNG" KHỎI "NẾP GẤP" BẰNG BẬC ĐA THỨC, KHÔNG BẰNG BÁN KÍNH MỜ

   Cách hiển nhiên là band-stop: mờ nhẹ trừ mờ mạnh. Nó hỏng ở đúng chỗ đề bài nói: một nếp gấp
   RỘNG và một dải sáng đèn HẸP có cùng tần số, nên không bán kính nào tách được hai thứ.

   Thứ phân biệt chúng không phải tần số mà là HÌNH DẠNG. Ánh sáng từ một softbox/strip là một
   trường trơn, đơn điệu, không có điểm uốn cục bộ — nó khớp gần như hoàn hảo với một mặt đa
   thức bậc thấp (đây đúng là mô hình "flat-field / illumination correction" mà kính hiển vi và
   máy quét dùng). Nếp gấp, đường nối, vết xước thì KHÔNG: chúng là cấu trúc cục bộ, và một đa
   thức bậc 3 trên toàn khung không có đủ bậc tự do để mô tả chúng. Nên chúng rơi hết vào phần dư.

   `clean_backdrop` = trừ đi phần dư đã lọc thông thấp, giữ nguyên mặt đa thức và giữ nguyên
   phần dư tần số cao (hạt nhiễu/vân giấy — bỏ nó đi là ra mảng nhựa, và mảng nhựa 8-bit thì
   banding trở lại ngay).

   Mặt đa thức còn có một tính chất mà không phép mờ nào có: NÓ ĐỘC LẬP ĐỘ PHÂN GIẢI THEO ĐỊNH
   NGHĨA. Hệ số khớp trên toạ độ chuẩn hoá [-1,1]², nên cùng một ảnh ở 1600px và 5464px cho cùng
   một mặt — không cần "bán kính phải là tỉ lệ", nó vốn không có bán kính.

2. UNIFY LIGHTING — CHIA CHO CHÍNH MẶT ĐA THỨC ĐÓ

   Cùng một phép khớp phục vụ cả hai thanh, nên bật cả hai không tốn gấp đôi. Chuẩn hoá về mức
   TRUNG BÌNH CÓ TRỌNG SỐ của mặt đó (không phải về max) để thanh này không kéo theo độ sáng
   tổng thể — người dùng kéo "làm đều ánh sáng" không mong ảnh sáng lên một stop.

3. DEBANDING — LÀM MỊN CÓ CỔNG + DITHER. DITHER LÀ TOÀN BỘ VẤN ĐỀ.

   Đây là thanh duy nhất có một kỹ thuật đã biết và đã được ngành dùng (GradFun / f3kdb /
   x264 --deband): ở vùng mà BIÊN ĐỘ BIẾN THIÊN CỤC BỘ chỉ cỡ vài bậc lượng tử, thay pixel bằng
   bản đã lọc thông thấp, RỒI CỘNG NHIỄU DITHER biên độ ~1 LSB.

   Bỏ bước dither là làm thanh trượt vô hiệu, và điều này KHÔNG hiển nhiên nên phải nói rõ: một
   dải 8-bit 100,100,…,99,99 sau khi làm mịn thành 99.97, 99.94, …, 99.02 — rồi `to_u8()` làm
   tròn — trả lại ĐÚNG các vòng đồng mức vừa xoá. Chỉ khi lưới lượng tử bị nhiễu ±0.5 LSB xô
   lệch từng pixel thì đường đồng mức mới tan thành hạt. Vì vậy phép đo nghiệm thu của thanh này
   phải làm trên ảnh ĐÃ MÃ HOÁ 8-BIT, không phải trên float.

   Ngưỡng cổng tính theo BẬC LƯỢNG TỬ ĐO ĐƯỢC CỦA CHÍNH ẢNH (`_quant_step`), không phải theo một
   số tuyệt đối: banding theo định nghĩa có biên độ đúng bằng một bậc lượng tử, nên đây là ngưỡng
   duy nhất không phụ thuộc tông da, đèn hay ống kính.

4. BLUR — TÍCH CHẬP CHUẨN HOÁ (NORMALIZED CONVOLUTION), KHÔNG PHẢI MỜ RỒI TRỘN

   Cách sai, và là cách ai cũng viết đầu tiên:  out = mờ(ảnh)·α + ảnh·(1−α)
   `mờ(ảnh)` lấy trung bình QUA cả pixel chủ thể, nên màu áo/tóc bị kéo ra ngoài nền thành một
   quầng đúng hình bóng chủ thể — chính là dáng "sticker cắt dán". Ống kính thật không làm thế:
   chủ thể CHE hậu cảnh, nó không trộn vào.

   Cách đúng, ba lớp:

     a) TRỌNG SỐ NGUỒN ≠ ALPHA GHÉP. Phép mờ chỉ được lấy mẫu từ pixel CHẮC CHẮN là nền:
        w = α^4. Alpha là xác suất "pixel này là nền"; ở đúng dải chuyển tiếp (α≈0.5, tức chỗ
        sợi tóc) w tụt còn 0.06, nên đóng góp của nó giảm 16 lần. Còn phép GHÉP cuối cùng thì
        dùng α mềm, đầy đủ, chưa bóp — vì đó mới là tỉ lệ phủ thật của pixel.
     b) CHUẨN HOÁ:  nền_mờ = mờ(ảnh·w) / mờ(w).  Mẫu số bù đúng phần trọng số bị thiếu, nên
        vùng ngay sát chủ thể được LẤP bằng nền ở xa lan vào — đúng nghĩa khuếch tán, thay vì
        bằng màu chủ thể.
     c) GHÉP Ở KHỔ GỐC với α SẮC NÉT:  out = ảnh·(1−α) + nền_mờ·α. Biên chủ thể vẫn là biên của
        ảnh gốc, nên nó SẮC — đúng như ống kính thật.

   Đo trên ca dựng riêng để phá (chủ thể trắng 1.0 trên nền đen 0.05, α lý tưởng): quầng sáng
   rò ra nền, đo ở vành 1–3σ ngoài chủ thể — xem bảng trong `_blur`.

     d) GỠ TRỘN Ở DẢI CHUYỂN TIẾP. Ba lớp trên chặn màu CHỦ THỂ rò ra nền. Chiều NGƯỢC LẠI
        vẫn hở: một pixel sợi tóc là hỗn hợp I = F·(1−α) + B·α, và công thức ghép ở (c) thay
        `B` bằng chính `I`, nên hệ số của F thành (1−α)² thay vì (1−α). Ở α = 0.5 sợi tóc mất
        MỘT NỬA độ đậm, và chỗ thiếu được lấp bằng màu nền cũ CÒN NÉT. Đó đúng là "viền người
        bị hút màu nền vào". Bản này ước lượng `B` bằng một tích chập chuẩn hoá thứ hai bán
        kính rất nhỏ, và chỉ dùng nó TRONG dải chuyển tiếp — xem `_blur`.

   MẶT NẠ CỦA THANH NÀY KHÔNG PHẢI MẶT NẠ CỦA BA THANH KIA. Ba thanh làm sạch khớp một mặt đa
   thức bậc 3 trên vùng phông; biên lệch vài pixel không dịch nổi một hệ số hồi quy trên 43k
   mẫu, nên mask MediaPipe 256² là đủ. Thanh `blur` thì BIÊN LÀ TẤT CẢ, y như đổi nền — đo trên
   demo_train_7 @1600px, trong dải sợi tóc hai mặt nạ lệch trung bình 0.177 và ảnh mờ ra khác
   nhau tới 0.587/1.0. Nên từ bản này `blur > 0` cũng mở cổng BiRefNet: xem `needs_matte()`.

   GAUSSIAN LÀ MẶC ĐỊNH, ĐĨA LÀ MỘT NÚM. Bokeh thật là ảnh của khẩu độ, tức một cái ĐĨA, và đĩa
   khác Gaussian đúng ở MỘT chỗ: cách nó dựng lại các ĐIỂM SÁNG CHÓI thành "bóng bokeh". Một tấm
   phông studio không có điểm sáng chói nào — đó là toàn bộ định nghĩa của phông studio — nên ở
   đúng ca dùng đó hai nhân cho kết quả không phân biệt được, trong khi Gaussian tách được thành
   hai chiều và rẻ hơn. Nhưng ống kính không chỉ chụp phông studio: đèn dây, đèn đường, nắng lọt
   qua lá là lúc người ta THẤY cái vòng tròn sáng mà họ mua f/1.4 để có. Nên đĩa có mặt, sau một
   thanh trượt mặc định 0 (`blur_bokeh`) — đo trên lưới 1024: Gaussian 24 ms, đĩa 51 ms.

   VÀ MỘT CHẤM SÁNG PHẢI SÁNG LÊN KHI NÓ NỞ RA. Trung bình CỘNG pha loãng nó thành xám; ống kính
   thật cộng năng lượng, tức trộn trong ánh sáng TUYẾN TÍNH. `blur_highlights` mờ trong miền
   `v^p` (p = 1..4) rồi khai căn — trung bình LUỸ THỪA. p = 1 là bản cũ, không đổi một bit.

   ĐỢT 2 (01/08/2026) — BA THỨ NỮA, VÀ CẢ BA ĐỀU TRẢ LỜI CÙNG MỘT CÂU CỦA ĐẠI CA: "như chức năng
   ảnh chân dung của apple iphone… thuật toán cần tự nhiên".

     e) MỜ THEO ĐỘ SÂU THẬT (`blur_depth`, mặc định 100). Nền mờ ĐỀU một mức là dấu hiệu "lớp mờ
        dán đè": ống kính thật cho vòng mờ tỉ lệ với |1/z − 1/z_nét|. Depth Anything V2 **Small**
        xuất thẳng độ sâu NGHỊCH ĐẢO, nên hiệu số thô của model ĐÃ tỉ lệ với bán kính vật lý —
        không phải dựng lại thang mét. 392², đo 234–250 ms một lần mỗi ảnh rồi trúng đệm. Xem
        `depth_map`, `depth_scale`, và `bootstrap.DEPTH` cho phần giấy phép (chỉ Small là
        Apache-2.0).

     f) TRẢ HẠT VỀ VÙNG ĐÃ MỜ (`blur_grain`, mặc định 15 — ĐO trên năm tấm studio, không chọn
        bằng cảm giác; xem `params.BackgroundParams.blur_grain`). Phép mờ xoá sạch hạt của
        hậu cảnh trong khi da và áo còn nguyên, và cái chênh đó tố cáo ảnh ghép nhanh hơn cả một
        cái viền. Dùng lại `noise.add` — KHÔNG dựng bộ sinh hạt thứ hai; xem `_bg_grain`.

     g) ĐƯỜNG CONG THANH TRƯỢT (`_blur_curve`). "Sẽ ko xoá quá mạnh đâu": cả buổi làm việc nằm ở
        nửa dưới thanh, mà thang thẳng chia nửa dưới cho nửa trên của bán kính. Đường cong nằm ở
        chỗ ĐỔI thanh sang sigma, KHÔNG ở trần — `BLUR_MAX_LONG` giữ nguyên từng chữ số.

=================================================================================================
HỢP ĐỒNG PREVIEW = EXPORT
=================================================================================================
Cả bốn phép đều chạy phần đắt của mình trên một LƯỚI CỐ ĐỊNH rồi mới trả về khổ người gọi, cùng
một mẹo mà `segment._refine` dùng cho hệ số guided filter và mà `freqsep` dùng cho bán kính lớn:
một trường đã lọc thông thấp bán kính R, theo định nghĩa, KHÔNG chứa chi tiết nhỏ hơn R — nên
tính nó ở thang thu nhỏ rồi phóng lên là đúng về toán, không phải cắt xén.

    mặt sáng đa thức   khớp và dựng ở lưới `FIT_GRID` = 256, rồi `resize`
    debanding          lọc và đo dải động ở lưới `DEBAND_GRID` = 512, rồi `resize`
    blur               tích chập chuẩn hoá ở lưới `_blur_grid()` ≤ `BLUR_GRID` = 1024

Vì preview (cạnh dài 1600) và export (cạnh dài 5464) đều LỚN HƠN cả ba lưới đó, cả hai đường
chạy đúng cùng một kích thước lưới với đúng cùng một bán kính pixel nguyên. Khác biệt còn lại
chỉ đến từ nội dung ảnh đã thu nhỏ, và đó là phần không thể và không nên bằng 0.

=================================================================================================
HỎNG THÌ LÙI, KHÔNG BAO GIỜ NÉM
=================================================================================================
Thiếu model · không có người trong khung · cả khung là người · ảnh xám · ảnh 1×1 · guide có NaN —
tất cả ra ảnh gốc hoặc một kết quả hợp lý. `apply()` không ném. Không có mask thì bốn thanh KHÔNG
làm gì: thà một thanh trượt im lặng còn hơn một thanh trượt làm mờ khuôn mặt vì đoán nền sai.
"""

from __future__ import annotations

import math
import threading
from dataclasses import dataclass

import cv2
import numpy as np

from pathlib import Path

from . import backdrop_shadow, core, nha_model, noise, segment
from .params import BackgroundParams

# --------------------------------------------------------------------------------------
# Hằng số — mỗi cái kèm cách suy ra và kèm chỗ nó hỏng
# --------------------------------------------------------------------------------------

#: Bậc của mặt đa thức mô tả ÁNH SÁNG CỐ Ý. 10 hệ số cho bậc 3 trên toạ độ chuẩn hoá [-1,1]².
#:
#: ĐÂY LÀ MỘT LỰA CHỌN, NÓI THẲNG. Bậc 3 đủ tả: rơi sáng một bên (bậc 1), rơi sáng hai bên kiểu
#: softbox chính giữa (bậc 2), và rơi sáng lệch tâm có "vai" (bậc 3). Nó KHÔNG đủ tả một nếp gấp
#: — một nếp gấp dài 8% khung hình cần bậc ~12 mới bám được — nên nếp gấp rơi vào phần dư, đúng
#: như thiết kế.
#:
#: HỎNG Ở ĐÂU. Bậc CAO hơn: một nếp gấp rất rộng (>30% khung) bắt đầu bị coi là ánh sáng và sống
#: sót qua `clean_backdrop`. Bậc THẤP hơn (1 hoặc 2): một cái cờ chắn sáng (flag/gobo) tạo bóng
#: gắt trên phông sẽ bị coi là nếp gấp và bị san phẳng — mà đó có thể là ý đồ của người chụp.
#: Đây là ranh giới ngữ nghĩa "đèn hay nếp", không có ngưỡng đo được nào phân xử hộ.
POLY_ORDER = 3

#: Lưới CỐ ĐỊNH để khớp và dựng mặt đa thức — cạnh dài, pixel.
#:
#: Không cần hơn: một đa thức bậc 3 có 10 bậc tự do, khớp trên 256×171 = 43k mẫu đã thừa 4000 lần.
#: Dựng ở lưới này rồi `resize` lên khổ gốc: sai số nội suy song tuyến của một đa thức bậc 3 mượt
#: cỡ h²·f''/8 với h = 1/256 → ~2e-6, tức dưới một phần nghìn bậc lượng tử 8-bit. Và vì cả preview
#: lẫn export đều thu về ĐÚNG lưới này, hai bên khớp trên cùng số mẫu.
FIT_GRID = 256

#: Tỉ lệ diện tích nền TỐI THIỂU để tin phép khớp. Dưới mức này (chủ thể chiếm gần hết khung, hoặc
#: model trả nền rỗng) hệ phương trình chuẩn suy biến và đa thức bậc 3 sẽ nội suy ra những giá trị
#: hoang đường ngoài vùng có dữ liệu. Lúc đó lùi về mặt HẰNG SỐ = trung bình có trọng số.
#: 0.02 = 2% khung; bốn ảnh mẫu cho 18.8%–35.7%, tức xa ngưỡng 9–18 lần.
MIN_BG_AREA = 0.02

#: Bán kính tách "nếp gấp" khỏi "hạt" trong phần dư — TỈ LỆ cạnh dài, sigma Gaussian.
#:
#: 0.0008 × 5464 = 4.4 px ở khổ xuất, × 1600 = 1.3 px ở preview. Trên ngưỡng hạt nhiễu/vân giấy
#: (1–2 px ở khổ xuất) và DƯỚI bề rộng nhỏ nhất của một nếp gấp thật (đo bằng mắt trên phông
#: giấy: 20–80 px ở 5464). Giữ phần trên bán kính này là lý do `clean_backdrop = 100` không ra
#: một mảng nhựa — và mảng nhựa 8-bit thì banding quay lại ngay.
CREASE_SIGMA_LONG = 0.0008

#: Lưới CỐ ĐỊNH để dựng trường nếp gấp — cạnh dài, pixel. Cùng lý do và cùng lập luận với
#: `FIT_GRID`/`DEBAND_GRID`/`BLUR_GRID`: một trường đã lọc thông thấp không chứa chi tiết nhỏ hơn
#: bán kính của nó, nên tính ở thang thu nhỏ rồi phóng lên là đúng về toán.
#:
#: 2048 chọn để vòng thu-phóng KHÔNG lấn át chính phép lọc: nó tương đương σ = 1/(2048·√12) =
#: 0.00014 cạnh dài, bằng 18% của `CREASE_SIGMA_LONG` = 0.0008, nên cộng vuông góc chỉ nới bán
#: kính tổng thêm 1.5%. Hạ xuống 1024 thì vòng thu-phóng thành 36% và bắt đầu tự nó quyết định
#: chỗ cắt "nếp gấp / hạt".
#:
#: Ở preview 1600px thì `_grid_shape` kẹp về chính 1600 — tức đường preview KHÔNG đổi hành vi so
#: với bản tính ở khổ gốc, chỉ đường export mới đi qua lưới này.
CREASE_GRID = 2048

#: Kẹp hệ số nhân của `clean_backdrop`/`unify_lighting`. Phép sửa là NHÂN (bóng đổ là hiện tượng
#: nhân trên hệ số phản xạ), nên mẫu số nhỏ là chỗ nó nổ. Sàn mẫu số là 1/255 — đúng một bậc
#: lượng tử, dưới đó pixel là đen và không có gì để sửa.
#: 4.0 = 2 stop. Quá 2 stop thì nhiễu bóng tối bị khuếch đại lên vượt xa cái banding vừa chữa —
#: đó là cách hỏng của mọi phép "flat field" làm quá tay.
GAIN_MAX = 4.0

#: Lưới CỐ ĐỊNH cho debanding. 512 chứ không phải 1024: bán kính lọc phải RỘNG HƠN một dải
#: (xem `DEBAND_SIGMA_LONG`), và ở 512 thì cùng một tỉ lệ ra kernel nhỏ hơn 2 lần, rẻ hơn 4 lần.
DEBAND_GRID = 512

#: Bán kính lọc thông thấp của debanding — TỈ LỆ cạnh dài, sigma.
#:
#: SUY TỪ BỀ RỘNG MỘT DẢI, không dò. Một phông chuyển từ L=0.50 xuống L=0.25 qua trọn cạnh dài
#: đi qua 64 mức 8-bit, nên mỗi dải rộng 1/64 ≈ 1.6% cạnh dài. Muốn xoá một bậc thì nhân lọc
#: phải phủ hơn một dải: sigma 0.02 cạnh dài = 1.25 dải, và Gaussian có đuôi nên tầm với thực
#: khoảng 3σ = 3.8 dải. Phông chuyển GẤP hơn (ít dải hơn, dải hẹp hơn) thì càng dễ; phông chuyển
#: CHẬM hơn cả khung (ví dụ chỉ 10 mức) có dải rộng 10% cạnh dài và sigma này không đủ — lúc đó
#: banding cũng gần như không thấy được vì mỗi bậc cách nhau 546 px.
DEBAND_SIGMA_LONG = 0.02

#: Bậc lượng tử — SUY TỪ ĐỘ SÂU BIT CỦA ĐẦU RA, không phải đo trên ảnh, và đây là một quyết định
#: có lý do dài.
#:
#: Bản đầu ĐO bậc lượng tử của ảnh đang cầm (kiểm xem mọi giá trị có nằm trên lưới k/255 không).
#: Nó SAI, và sai đúng ở chỗ nguy hiểm nhất: preview được `_load()` thu nhỏ về 1600px, nên nó
#: KHÔNG còn nằm trên lưới 8-bit, trong khi export ở khổ gốc thì còn. Hai đường đo ra hai bậc
#: khác nhau ⇒ hai cổng khác nhau ⇒ preview và export debanding khác nhau. Bước màu chạy trước
#: cũng phá lưới y hệt.
#:
#: Bậc ĐÚNG để chống là bậc mà ảnh SẼ BỊ lượng tử hoá khi ghi ra: `core.to_u8()` và `cv2.imencode`
#: đều là 8 bit. Đó là hằng số của ĐỊNH DẠNG ĐẦU RA, không phải của bốn tấm ảnh mẫu, và nó giống
#: nhau ở preview lẫn export theo đúng định nghĩa.
#:
#: HỎNG Ở ĐÂU: ngày nào engine xuất 16-bit TIFF thì con số này phải thành 1/65535, nếu không
#: dither sẽ thừa 256 lần và thành hạt nhìn thấy được. Vì vậy nó là THAM SỐ của `_deband`, không
#: phải một hằng số chôn trong thân hàm.
QUANT_STEP = 1.0 / 255.0

#: Cổng "phẳng": dải động cục bộ, tính bằng BẬC LƯỢNG TỬ. Dưới `LO` bậc là chắc chắn banding
#: (theo định nghĩa banding có biên độ 1 bậc mỗi vòng, nên một vùng chứa 4 vòng có dải động 4
#: bậc); trên `HI` bậc là chi tiết thật, không đụng vào. Giữa hai mức thì `smoothstep` — cắt cứng
#: ở đây để lại đúng một đường viền quanh vùng được xử lý, tức đổi một lỗi nhìn thấy này lấy một
#: lỗi nhìn thấy khác.
#:
#: 4 bậc = 1.6% độ sáng. Vân da, sợi vải, sợi tóc đều vượt xa mức đó (đo trên vùng da của ảnh
#: mẫu: dải động cục bộ 18–47 bậc), nên cổng này KHÔNG mở trên chi tiết thật kể cả khi mask nền
#: có rò. Nó là lớp bảo vệ thứ hai sau alpha.
DEBAND_RANGE_LO, DEBAND_RANGE_HI = 4.0, 8.0

#: Biên độ dither, tính bằng bậc lượng tử. 1.0 = TPDF ±1 LSB (hiệu hai biến đều), đúng liều chuẩn
#: của ngành: nó khử cả moment 1 lẫn moment 2 của sai số lượng tử, tức đường đồng mức biến mất
#: hoàn toàn chứ không chỉ mờ đi. Lớn hơn thì thấy hạt; nhỏ hơn thì đường đồng mức còn sót.
DITHER_STEPS = 1.0

#: Cạnh của ô nhiễu dither. Sinh 45 triệu số ngẫu nhiên mất ~400 ms; lát một ô 256×256 mất ~30 ms
#: và ở biên độ 1 LSB thì chu kỳ lặp 256 px là thứ không thiết bị hiển thị nào phân giải nổi.
#: Cố định seed để kéo thanh trượt KHÔNG làm hạt nhiễu bò — nhiễu đổi mỗi khung là lỗi nhìn thấy
#: rõ hơn nhiều so với chính cái banding.
DITHER_TILE = 256
DITHER_SEED = 20260729

#: Lưới TỐI ĐA cho phép mờ hậu cảnh. Preview (1600) và export (5464) đều lớn hơn nó, nên cả hai
#: chạy tích chập trên CÙNG một lưới — đây là chỗ hợp đồng preview=export của thanh `blur` được
#: đóng lại, và `blur` là thanh dễ phá hợp đồng nhất vì bán kính của nó lớn nhất.
BLUR_GRID = 1024

#: Sigma MỤC TIÊU tính bằng pixel của lưới mờ. Lưới được CHỌN THEO nó: lưới = sigma_mục_tiêu /
#: tỉ_lệ_bán_kính, nên nhân Gaussian luôn cỡ 8 px bất kể người dùng kéo tới đâu → chi phí gần
#: như hằng số. 8 px đủ để nhân rời rạc không còn là xấp xỉ thô (kernel 49 tap).
BLUR_SIGMA_PX = 8.0

#: Bán kính mờ hậu cảnh TỐI ĐA — tỉ lệ cạnh dài, ở giá trị thanh trượt 100.
#: 0.02 × 5464 = 109 px sigma. Tham chiếu: 85mm f/1.4, mẫu cách 2 m, phông sau mẫu 1.5 m cho
#: đường kính vòng mờ cỡ 1.5–2.5% cạnh dài. Lớn hơn nữa thì không còn giống ống kính nào mà
#: giống một lớp mờ dán đè.
BLUR_MAX_LONG = 0.02

#: Số mũ bóp trọng số NGUỒN của phép mờ. Xem mục 4 ở đầu file: alpha là xác suất, w = α^4 làm
#: pixel ở đúng dải chuyển tiếp (α=0.5, chỗ sợi tóc) chỉ còn 1/16 tiếng nói.
#: CAO hơn: vùng sát chủ thể được lấp bằng nền ở xa, mất màu nền cục bộ (thấy rõ nếu phông có
#: gradient gắt). THẤP hơn: màu tóc/áo rò ra thành quầng — đúng lỗi cần tránh.
BLUR_SOURCE_POWER = 4

#: Sàn của mẫu số trong tích chập chuẩn hoá. Dưới mức này pixel nằm sâu trong chủ thể, cửa sổ
#: Gaussian không chạm được nền nào, và thương số là số vô nghĩa. Ở đó alpha ghép ≈ 0 nên giá
#: trị không đi tới đâu, nhưng vẫn phải trả về một số HỮU HẠN và trong dải — nếu không một NaN
#: sẽ lan ra cả bán kính kernel ở lần lọc sau.
BLUR_DEN_FLOOR = 1e-3

#: Bán kính ước lượng NỀN CỤC BỘ CHƯA MỜ — tính theo PHẦN của chính sigma mờ, không theo pixel.
#:
#: Đơn vị này là bắt buộc chứ không phải tiện tay. Lưới mờ KHÔNG cố định: `_blur_grid` chọn nó
#: sao cho sigma luôn ~8 px, nên ở thanh mờ 100 lưới là 400 còn ở thanh mờ 10 lưới là 1024. Một
#: hằng số tính bằng pixel lưới vì thế có hai ý nghĩa vật lý khác nhau ở hai đầu thanh trượt —
#: đúng cái bẫy mà cả engine này chọn đơn vị tỉ lệ để tránh.
#:
#: TRẦN LÀ CHÍNH SIGMA MỜ, và đó là ràng buộc có ý nghĩa: nếu bán kính này bằng hoặc hơn sigma mờ
#: thì `B_nền` trở nên rộng ngang `nền_mờ`, hiệu của chúng tiến về 0 và phép gỡ trộn tự vô hiệu.
#: 0.5 là nửa đường tới cái trần đó.
#:
#: ĐO (ca bán tổng hợp ở docstring `_blur`, hệ số F trong dải, lý tưởng 0.4950):
#:     0.125·σ  0.4160      0.25·σ  0.4225      0.5·σ  0.4280      1.5·σ  0.4395
#: Lợi ích bão hoà rất sớm; phần đuôi phải trả bằng một vành sửa rộng hơn quanh chủ thể.
BLUR_FILL_SIGMA_FRAC = 0.5

#: Cửa "pixel này là nền THUẦN" — theo alpha NỀN. Trên `HI` thì chính pixel đang xét ĐÃ LÀ nền,
#: nên `B = ảnh` và phép gỡ trộn tắt hẳn (kết quả TRÙNG BIT bản cũ). Dưới `LO` thì pixel là hỗn
#: hợp và phải gỡ.
#:
#: VÌ SAO PHẢI CÓ CỬA NÀY chứ không dùng thẳng ước lượng `B` ở mọi nơi: `B` được dựng trên lưới
#: ≤1024 rồi phóng lên, nên ở khổ xuất (5464) nó KHÔNG mang chi tiết nhỏ hơn 5.3 px. Dùng nó ở
#: giữa vùng nền thì hiệu `ảnh − B` là toàn bộ chi tiết cao tần của phông, và nó sẽ được cộng
#: ngược trở lại — tức phông không mờ nữa. Cửa này giới hạn phép gỡ vào ĐÚNG dải chuyển tiếp.
#:
#: 0.90 chọn theo chỗ hỏng: dải nền-thuần phải đủ rộng để không có "vòng nhoè" quanh chủ thể.
#: 0.55 là chỗ một pixel bắt đầu chứa nhiều chủ thể hơn nền một cách rõ rệt.
#:
#: ĐÃ NGHỈ HƯU 01/08/2026 — GIỮ LẠI VÌ SỐ ĐO CỦA NÓ LÀ CHỨNG CỨ. Cửa này chính là chỗ 15% độ đậm
#: sợi tóc còn thiếu đang nằm, và nó KHÔNG chia đều theo dải: xem `BLUR_UNMIX_EPS`. Hai hằng số
#: này không còn ai đọc; xoá hẳn thì lần sau có người lại dựng lại đúng cái cửa ấy.

#: Chính quy hoá của phép GỠ TRỘN TỰ HIỆU CHUẨN — thay cho cửa `BLUR_UNMIX_LO/HI` cũ (đã xoá 18/08).
#:
#: ==========================================================================================
#: 15% ĐỘ ĐẬM SỢI TÓC CÒN THIẾU NẰM Ở ĐÂU — ĐO TRƯỚC, RỒI MỚI SỬA
#: ==========================================================================================
#: Đo trên đúng ca bán tổng hợp của docstring `_blur` (alpha THẬT demo_train_7 @1600px, dải
#: 0.1 < s < 0.9 = 19 063 px = 1.12% khung, s trung bình 0.4950), MỔ ĐỘ LỢI THEO TỪNG DẢI s:
#:
#:      dải s        n px     cách cũ    bản gỡ trộn    lý tưởng   cổng `m` trung bình
#:      0.1–0.2      3 631     0.0385      0.0616        0.1466        0.063
#:      0.2–0.3      2 354     0.0768      0.2068        0.2481        0.389
#:      0.3–0.4      2 062     0.1350      0.3699        0.3496        0.792
#:      0.4–0.5      1 656     0.2122      0.4687        0.4478        0.990
#:      0.5–0.6      1 784     0.3152      0.5317        0.5527        1.000
#:      0.7–0.8      2 211     0.5715      0.6966        0.7521        1.000
#:      0.8–0.9      3 513     0.7351      0.8101        0.8552        1.000
#:
#: Phần thiếu KHÔNG trải đều — nó dồn về đầu s NHỎ, tức đúng chỗ sợi tóc MẢNH NHẤT: ở dải
#: 0.1–0.2 phép gỡ chỉ vá được 21% khoảng cách, ở 0.2–0.3 được 76%, từ 0.3 trở lên gần trọn.
#: Nguyên nhân đọc thẳng ra ở cột cuối: cổng `m` mở theo alpha NỀN, và ở s = 0.15 nó mới có
#: 0.063 — nó khoá gần hết phép sửa tại chính những pixel cần sửa nhất. Riêng hai dải đầu góp
#: 0.0213 trên tổng thiếu 0.0384, tức 55%.
#:
#: Phần còn lại (dải s cao, cổng đã mở hết 1.000) là lỗi BIÊN ĐỘ, và nó có công thức:
#:      L      = ⟨I⟩   = ⟨s⟩·(F − B) + B
#:      B_nền  = ⟨I⟩_w = ⟨s⟩_w·(F − B) + B          (w = α^4, xem `BLUR_SOURCE_POWER`)
#:      ⇒ L − B_nền = k·(F − B),   k = ⟨s⟩ − ⟨s⟩_w
#: Số hạng sửa ĐÚNG là `s·(F − B)` với `s` của CHÍNH pixel. Bản cũ cấp `k·(F − B)`, mà `k` là
#: một đại lượng của CỬA SỔ. Hai thứ chỉ bằng nhau khi cửa sổ đồng nhất — không bao giờ ở biên.
#:
#: ==========================================================================================
#: CÁCH CHỮA: ĐO CHÍNH `k` RỒI CHIA NÓ RA
#: ==========================================================================================
#: `k` đo được ngay, không tốn thêm ẩn số nào: chạy đúng hai toán tử ấy lên chính TRƯỜNG ALPHA.
#:      (F − B) ≈ (L − B_nền) · k/(k² + ε²)        ← chia CÓ chính quy hoá
#:      sửa      = s · (F − B)                     ← `s` ở khổ gốc, sắc nét
#: Ở nền thuần `s = 0` nên số hạng TỰ TẮT — không cần cổng nữa, và đó là lý do cổng bị bỏ chứ
#: không phải vì nó thừa.
#:
#: Ý NGHĨA CỦA ε, KHÔNG PHẢI MỘT SỐ DÒ ĐƯỢC. Với một cửa sổ mà chủ thể chiếm tỉ lệ diện tích `f`
#: (pixel thuần, không lẫn), `⟨s⟩ = f` và `⟨s⟩_w = 0`, nên `k = f`. Tức `k` CHÍNH LÀ tỉ lệ chủ
#: thể trong cửa sổ. ε = 0.15 nghĩa là: cửa sổ nào có dưới 15% diện tích là chủ thể thì không đủ
#: dữ liệu để tách F khỏi B, và phép sửa bị dập dần thay vì nổ. Trần khuếch đại là 1/(2ε) = 3.33.
#:
#: ĐO (bốn cột phải canh CÙNG LÚC — cột 2 và 3 là hai con số của cái bẫy đã gặp, không phải để
#: khoe; `giữ%` = độ lợi F trong dải / lý tưởng, `lem` = hoa văn nền cũ CÒN NÉT chiếu lên chính
#: nó, `quầng` = độ lợi F ở vành nền thuần sát biên):
#:
#:      thanh mờ      giữ%              lem%              quầng
#:                 cũ  →  nay        cũ  →  nay        cũ  →  nay
#:      10       89.4 → 98.7       19.02 → 18.58     0.0108 → 0.0108
#:      30       91.2 → 98.4       19.10 → 19.44     0.0073 → 0.0075
#:      60       91.8 → 97.4       18.54 → 18.59     0.0055 → 0.0056
#:      100      92.2 → 97.1       18.39 → 18.39     0.0046 → 0.0048
#:
#: Và độ đồng đều THEO DẢI s ở thanh 100, thứ mà một con số trung bình giấu mất:
#:      cũ   0.1–0.3: 64%   0.3–0.5: 105%   0.5–0.7: 94%   0.7–0.9: 94%
#:      nay  0.1–0.3: 96%   0.3–0.5:  94%   0.5–0.7: 97%   0.7–0.9: 99%
#:
#: ε NHỎ HƠN LÀ VƯỢT 100%, KHÔNG PHẢI TỐT HƠN: ε = 0.05 cho 100.8–106.9%, tức sợi tóc ĐẬM HƠN
#: mức đáng có — một cái viền tối quanh đầu, cùng họ lỗi với cái viền sáng mà cả hàm này tránh.
#: ε = 0.40 tụt về 85–86%, đúng bằng bản cũ. 0.15 là chỗ giữ 97–99% mà chưa đầu nào vượt 101%.
BLUR_UNMIX_EPS = 0.15

#: Số mũ miền luỹ thừa ở `blur_highlights = 100`. Mờ trong miền `v^p` rồi khai căn `p` là lấy
#: TRUNG BÌNH LUỸ THỪA thay vì trung bình cộng — một chấm sáng nhỏ giữ được năng lượng khi trải
#: ra thay vì bị pha loãng thành xám.
#:
#: 4.0 chứ không hơn: p = 2.2 đã xấp xỉ trộn trong ánh sáng tuyến tính (đúng thứ ống kính làm),
#: p = 4 là "quá tay có chủ đích" để người dùng còn chỗ kéo. Trên nữa thì float32 bắt đầu mất
#: chính xác ở đuôi tối (0.01^8 = 1e-16) và vùng tối của phông nổi hạt.
BLUR_HIGHLIGHT_POWER = 4.0

#: Bán kính đĩa / sigma Gaussian ở CÙNG phương sai. Đĩa bán kính R có phương sai mỗi trục R²/4,
#: nên R = 2σ. Ràng buộc này là lý do kéo `blur_bokeh` KHÔNG làm ảnh mờ thêm hay bớt — nó chỉ
#: đổi DÁNG của vòng mờ. Thiếu nó thì thanh "hình khẩu độ" kiêm luôn thanh "độ mờ".
BLUR_DISC_OVER_SIGMA = 2.0

#: Độ dốc của đường cong thanh trượt TẠI 0 — phần TUYẾN TÍNH của `_blur_curve`.
#:
#: VÌ SAO CÓ ĐƯỜNG CONG (Đại ca chốt 01/08/2026, mục D3): "sẽ ko xoá quá mạnh đâu". Cả buổi làm
#: việc nằm ở nửa dưới thanh trượt, mà thang tuyến tính chia nửa dưới cho nửa trên của bán kính
#: — tức một nửa số nấc dùng để chọn giữa các mức ĐÃ quá tay. Đường cong dồn độ phân giải xuống
#: nửa dưới. TRẦN KHÔNG ĐỔI (`BLUR_MAX_LONG` giữ nguyên): ở 100 vẫn đúng bán kính cũ, nên vẫn
#: còn đường lên khi cần mạnh — đó là ràng buộc D3 nói rõ, và nó là lý do đường cong nằm ở chỗ
#: ĐỔI thanh sang sigma chứ không phải ở trần.
#:
#: VÌ SAO CÓ SÀN TUYẾN TÍNH, KHÔNG PHẢI `x⁴` THUẦN — BÀI HỌC ĐÃ TRẢ GIÁ Ở `fs_texture_min_px`
#: (01/08): một thang mà nhiều nấc không đổi được ảnh thì thanh trượt câm ở đúng những nấc đó.
#: Luỹ thừa thuần có độ dốc BẰNG 0 tại gốc, nên cả một chùm nấc đầu trùng nhau.
#:
#: SÀN CHỌN BẰNG SỐ NẤC CHẾT ĐO ĐƯỢC, KHÔNG BẰNG MỘT CÔNG THỨC TRÊN GIẤY. Đo trên demo_train_7
#: @1600px (khổ người dùng THẬT SỰ kéo — bản đầu em suy sàn từ khổ xuất 5464 và ra 0.28, rồi đo
#: lại ở preview thì thấy bốn nấc chết; khổ xuất không phải chỗ người ta kéo thanh trượt). "Chết"
#: = ảnh không đổi nổi 0.5/255 so với nấc liền trước:
#:
#:      t     luỹ thừa   f(25)    f(50)    f(75)    nấc chết trong 2..30
#:      1.00  (tuyến tính) 0.2500  0.5000  0.7500   không có
#:      0.28  x³         0.0813   0.2300   0.5137   2, 3, 4, 5
#:      0.40  x³         0.1094   0.2750   0.5531   2, 3, 4
#:      0.50  x⁴         0.1270   0.2812   0.5332   2, 3
#:      0.60  x⁴         0.1516   0.3250   0.5766   2            ← chọn
#:
#: 0.60 với luỹ thừa 4 là chỗ chỉ còn ĐÚNG MỘT nấc chết (nấc 2, bán kính 0.19 px ở preview —
#: dưới mức mà bất kỳ phép đo nào bắt được) mà nửa dưới thanh vẫn chỉ phủ 32.5% bán kính thay vì
#: 50%. Hạ sàn nữa thì đổi một nấc chết lấy 4% độ mượt — không đáng.
BLUR_CURVE_FLOOR = 0.60

#: Luỹ thừa của phần PHI TUYẾN trong `_blur_curve`. Xem `BLUR_CURVE_FLOOR` cho bảng đo.
BLUR_CURVE_POWER = 4.0

#: Số LỚP mờ dựng sẵn khi bản đồ độ sâu điều khiển bán kính. Xem `_blur` — lớp k mang sigma
#: `k/(N−1) · σ_max`, và độ sâu nội suy TUYẾN TÍNH giữa hai lớp kề.
#:
#: 4 chứ không 8: chi phí là tổng sigma phải tích chập, và thang đều cho tổng
#: `σ·(1 + √3 + √5)/3 = 1.55·σ` — tức đắt hơn một lượt mờ đơn 55%, đo được 18 ms → 28 ms ở lưới
#: 1024×683. Lên 8 lớp thì tổng thành 2.3·σ mà sai số nội suy vốn đã dưới ngưỡng nhìn thấy: hai
#: lớp kề nhau chỉ cách nhau σ/3, và bản đồ độ sâu là một trường TRƠN nên gần như không có pixel
#: nào rơi vào giữa hai lớp cách xa nhau.
#:
#: 4 cũng là số nhỏ nhất còn tả được "gần / hơi xa / xa / rất xa" — 3 lớp thì bước nhảy σ/2 bắt
#: đầu thấy được thành vành trên một bức tường nghiêng.
DEPTH_LEVELS = 4

#: Cạnh vuông đưa vào Depth Anything V2 Small. Model chấp nhận mọi khổ chia hết cho 14; đo trên
#: chính máy này (M1 Pro, CPUExecutionProvider): 392² → 234–367 ms, 518² → 442–445 ms.
#: (Dải 234–367 là dao động theo tải máy trên CÙNG một lời gọi, không phải theo đầu vào.)
#: Trọn `depth_map` ở khổ xuất 44.8 MP: 494 ms lần đầu, 1.7 ms mỗi lần trúng đệm.
#:
#: 392 là ĐỦ và 518 là lãng phí, vì bản đồ này chỉ điều khiển ĐỘ MỜ — một đại lượng trơn, được
#: đưa tiếp về lưới mờ (≤1024) rồi nội suy. Chi tiết dưới 14 px của ảnh gốc không sống sót qua
#: chuỗi đó dù model có trả về hay không, nên trả thêm 190 ms để sinh ra nó là trả cho rác.
DEPTH_INPUT = 392

#: Phân vị của "xa nhất" khi chuẩn hoá độ sâu về 0..1 trên vùng NỀN.
#:
#: KHÔNG dùng max: bản đồ độ sâu luôn có vài chục pixel ngoại lai ở mép khung (model không có
#: dữ liệu ngoài biên và ngoại suy), và chia cho một ngoại lai là kéo TOÀN BỘ phần còn lại xuống
#: — nền xa nhất sẽ chỉ nhận 60–70% bán kính đáng có, tức thanh trượt tự yếu đi mà không ai
#: hiểu vì sao. 95% cắt đúng phần đuôi đó và giữ nguyên trần cho vùng nền thật.
DEPTH_FAR_PCTL = 95.0

#: Ngưỡng alpha CHỦ THỂ để lấy mặt phẳng LẤY NÉT. Trên mức này chắc chắn là chủ thể, và độ sâu
#: TRUNG VỊ của vùng đó là mặt phẳng mà ống kính đang nét — đúng định nghĩa ảnh chân dung.
#: Trung vị chứ không trung bình: tóc bay và viền vai kéo trung bình về phía nền.
DEPTH_SUBJECT_MIN = 0.5

#: Trần số bản đồ độ sâu giữ trong bộ nhớ đệm. Mỗi bản là `DEPTH_INPUT`² float32 = 0.6 MB, nên
#: trần này là chuyện ĐÚNG ẢNH chứ không phải chuyện dung lượng: giữ 4 bản đủ cho đường "nhảy
#: qua nhảy lại giữa hai tấm để so" mà `_SESSIONS` đã tả.
_DEPTH_CACHE_MAX = 4

#: Cạnh dài của mẫu dùng để BĂM ảnh làm khoá bộ nhớ đệm độ sâu. Ảnh khổ xuất lấy mẫu thưa dần
#: sao cho mẫu luôn cỡ 256 px cạnh dài — đo: 0.16 ms ở stride 64 trên ảnh 5464×8192, so với
#: 234 ms cho một lần chạy model. Băm CHỨ KHÔNG dùng `id()`: `apply()` nhận một mảng MỚI mỗi
#: lần kéo slider, nên `id()` không bao giờ trúng.
_DEPTH_KEY_LONG = 256

#: Biên độ hạt trả về nền ở `blur_grain = 100`, thang gamma 0..1. 6/255 ≈ 0.0235.
#:
#: VÌ SAO PHẢI TRẢ HẠT (Đại ca chốt 01/08/2026, mục D2): phép mờ xoá SẠCH hạt của hậu cảnh, còn
#: da và áo thì còn nguyên. Nền mịn như nhựa nằm cạnh da còn hạt là dấu hiệu ghép ảnh rõ nhất —
#: rõ hơn cả một cái viền, vì viền thì người ta còn ngờ là do đèn.
#:
#: 6/255 chọn theo cùng lập luận đã dựng `noise.GRAIN_SIGMA`: Portra 400 quét 4000 dpi cho
#: ~4/255 ở trung gian, máy số ISO 800–1600 cho 2–5/255. Trần 6/255 vừa qua mức ồn nhất mà một
#: tấm studio còn gặp — trên nữa là thêm nhiễu chứ không phải trả lại nhiễu.
#:
#: THANG NÀY BẤT BIẾN ĐỘ PHÂN GIẢI vì nó đi qua `noise.add`, nơi cỡ ô lưới quy về mốc 1600 px
#: (`noise.GRAIN_CELL_REF`). Đây là lý do KHÔNG tự đo hạt của chính ảnh rồi khớp lại: hạt đo ở
#: preview 1600px và hạt đo ở khổ xuất 5464px là hai con số khác nhau (thu nhỏ là trung bình
#: hoá, nó ĂN nhiễu), nên một núm "tự khớp" sẽ cho preview và export hai lượng hạt khác nhau —
#: đúng cái hợp đồng mà cả file này dựng lên để giữ.
BG_GRAIN_MAX = 6.0 / 255.0

#: Loại hạt trả về nền: ĐƠN SẮC. `noise._KIND_SPLIT["mono"] = 0` nên ba kênh dùng chung đúng một
#: trường nhiễu.
#:
#: Không phải "film" (có mặt nạ độ sáng — nền tối sẽ sạch hạt trong khi phần nét vẫn có, tức là
#: dựng lại đúng cái chênh lệch vừa đi xoá) và không phải "digital" (tách kênh 0.70, tức nhiễu
#: MÀU nổi hơn nhiễu sáng). Nhiễu màu rải lên một tấm phông trơn đọc ra là "ảnh bẩn", còn nhiễu
#: sáng đọc ra là "kết cấu". Đây là núm trả lại kết cấu, nên nó là hạt sáng.
BG_GRAIN_KIND = "mono"

#: Bán kính mờ (pixel ĐẦU RA) mà dưới nó hạt CHƯA bị xoá, nên không có gì để trả lại.
#:
#: Suy từ công thức chứ không dò: nhiễu trắng qua Gaussian σ còn lại biên độ `1/(2σ√π)`. Ở
#: σ = 0.3 px còn 94% — trả hạt vào đó là CỘNG THÊM nhiễu, không phải phục hồi. Trọng số trả
#: hạt vì vậy là `1 − 1/(2σ√π)`, kẹp về 0..1: 0.06 ở σ = 0.3 · 0.72 ở σ = 1 · 0.96 ở σ = 8.
BG_GRAIN_SIGMA_FLOOR = 1.0 / (2.0 * math.sqrt(math.pi))


# --------------------------------------------------------------------------------------
# Tiện ích nội bộ
# --------------------------------------------------------------------------------------

_dither_lock = threading.Lock()
_dither_tile: np.ndarray | None = None

#: Bộ núm Control Center đã nạp, kèm mtime để biết khi nào phải đọc lại.
_tuning_cache: "tuple[float, object] | None" = None
_tuning_lock = threading.Lock()


def _tk(name: str, default: float) -> float:
    """
    Giá trị núm `Phông nền` từ Control Center, hoặc hằng số của file nếu chưa có gì đè lên.

    VÌ SAO FILE NÀY TỰ ĐỌC CẤU HÌNH thay vì nhận một `EngineTuning` như `freqsep`/`color`:
    `background.apply()` KHÔNG có tham số `tuning`, và `pipeline.apply()` — chỗ duy nhất giữ
    bộ núm đã nạp — không truyền nó xuống. Sửa đúng là thêm `tuning=` vào chữ ký rồi để
    `pipeline` truyền `t`; đó là một sửa đổi ở `pipeline.py`, và đợt này file đó thuộc luồng làm
    việc khác. Trong lúc chờ, đường này CHẠY THẬT — núm vặn trên Control Center có tác dụng ngay
    — thay vì khai một núm rồi để nó câm, đúng cái bẫy `from_dict` bỏ khoá lạ im lặng.

    Theo dõi mtime, cùng lý do đã ghi ở `pipeline._tuning()`: sửa núm phải có tác dụng ngay mà
    không phải khởi động lại engine.
    """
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
    except Exception:
        return float(default)


def _smoothstep(x: np.ndarray) -> np.ndarray:
    t = np.clip(x, 0.0, 1.0)
    return (t * t * (3.0 - 2.0 * t)).astype(np.float32)


def _finite(a: np.ndarray) -> bool:
    """
    Mảng có hoàn toàn hữu hạn không — bằng MỘT phép rút gọn, không bằng một mảng bool tạm.

    `np.isfinite(a).all()` cấp phát một mảng bool bằng đúng số phần tử: 45 MB ở khổ xuất, và nó
    được gọi hai lần mỗi lần render. `a.sum()` là một phép rút gọn không cấp phát gì, và mọi
    NaN/±inf đều lan sang tổng (inf + −inf = nan, vẫn không hữu hạn). Tổng 44.8 triệu giá trị
    trong 0..1 lớn nhất là 4.5e7, còn xa trần 3.4e38 của float32 nên không có nguy cơ tràn.
    """
    try:
        return bool(np.isfinite(np.float64(a.sum())))
    except Exception:
        return False


def _luma(img: np.ndarray) -> np.ndarray:
    """BGR float32 0..1 (hoặc ảnh xám) → luma float32, hữu hạn, liên tục trong bộ nhớ."""
    g = np.asarray(img)
    if g.ndim == 3:
        if g.shape[2] >= 3:
            g = cv2.cvtColor(np.ascontiguousarray(g[..., :3], dtype=np.float32),
                             cv2.COLOR_BGR2GRAY)
        else:
            g = g[..., 0]
    g = np.asarray(g, dtype=np.float32)
    if not np.isfinite(g).all():
        g = np.nan_to_num(g, nan=0.0, posinf=1.0, neginf=0.0)
    return np.ascontiguousarray(g)


def _grid_shape(shape: tuple, long_edge: int) -> tuple:
    """(h, w) sau khi đưa cạnh dài về `long_edge`, giữ tỉ lệ, sàn 8 px ở cạnh ngắn."""
    h, w = int(shape[0]), int(shape[1])
    long_edge = max(8, min(int(long_edge), max(h, w)))
    s = float(long_edge) / max(1, max(h, w))
    if w >= h:
        return max(8, int(round(h * s))), long_edge
    return long_edge, max(8, int(round(w * s)))


def _shrink(img: np.ndarray, shape: tuple, *, fast: bool = False) -> np.ndarray:
    """
    Thu về `shape` = (h, w) — trung bình vùng, không lấy mẫu điểm.

    `fast=True` đi qua chuỗi `pyrDown` trước rồi mới INTER_AREA nốt quãng cuối: từ 5464px xuống
    256px là 5.9 ms thay vì 90 ms, nhanh 15 lần. `pyrDown` là lọc Gaussian 5-tap rồi lấy mẫu
    chẵn — nó khử chồng phổ ĐÚNG như INTER_AREA cần, chỉ khác dạng nhân, nên đây là mip-chain
    kinh điển chứ không phải xấp xỉ ẩu.

    NHƯNG NÓ KHÔNG DÙNG ĐƯỢC Ở MỌI CHỖ, và đây là điều ĐO RA CHỨ KHÔNG ĐOÁN. Số bước pyramid
    phụ thuộc tỉ lệ thu, mà tỉ lệ thu ở preview (1600→512, một bước) khác export (5464→512, ba
    bước) — nên hai đường attenuate nhiễu khác nhau, và cổng của `_deband` đọc chính mức nhiễu
    đó. Bật `fast` cho đường deband làm drift preview↔export tăng vọt:

        %px lệch > 3 LSB      mốc chưa xử lý 0.040
        deband, INTER_AREA    0.130            deband, pyramid  0.369   ← gấp 2.8 lần

    Nên `fast` CHỈ dùng cho `_light_surface`, nơi đầu ra là 10 hệ số của một đa thức bậc 3: một
    chênh lệch mức nhiễu không dịch nổi một hệ số hồi quy trên 43k mẫu. Đo lại sau khi tách: mặt
    sáng ở 44.8 MP từ 330 ms xuống 14 ms, và drift của `clean`/`unify` không đổi.
    """
    h, w = shape
    if img.shape[:2] == (h, w):
        return img
    if w > img.shape[1] or h > img.shape[0]:
        return cv2.resize(img, (w, h), interpolation=cv2.INTER_LINEAR)
    if fast:
        # Chỉ hạ bằng pyramid khi còn thu được ít nhất 2× nữa — nếu không thì vượt qua đích.
        while img.shape[1] // 2 >= w and img.shape[0] // 2 >= h and min(img.shape[:2]) >= 8:
            img = cv2.pyrDown(img)
        if img.shape[:2] == (h, w):
            return img
    return cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA)


def _pct(a: np.ndarray, mask: np.ndarray, q, step: int = 4):
    """
    Phân vị của `a` trên vùng `mask`, tính trên MẪU THƯA.

    `np.percentile(a[mask], …)` chép ra một mảng vài triệu phần tử rồi SẮP XẾP nó: đo ở 20 MP là
    212 ms, còn lấy một pixel trên mỗi 4×4 là 11 ms (nhanh 19 lần) và cho cùng con số tới ba chữ
    số — phân vị là thống kê toàn cục, một triệu mẫu đã thừa cho phân vị 0.1%.

    Hôm nay chỗ gọi duy nhất (`_clean_and_unify`) đã chạy ở lưới `CREASE_GRID` = 2048 nên nó
    truyền `step=1`; `step` mặc định 4 là để hàm này vẫn an toàn nếu ai đó gọi nó ở khổ gốc.
    """
    v = a[::step, ::step][mask[::step, ::step]]
    if v.size < 256:
        v = a[mask]
    if v.size == 0:
        return None
    return np.percentile(v, q)


def _grow(img: np.ndarray, shape: tuple) -> np.ndarray:
    """Phóng về `shape` = (h, w) bằng INTER_LINEAR. Chỉ dùng cho trường ĐÃ lọc thông thấp."""
    h, w = shape
    if img.shape[:2] == (h, w):
        return img
    return cv2.resize(img, (w, h), interpolation=cv2.INTER_LINEAR)


def _gauss(img: np.ndarray, sigma: float, *, dst: np.ndarray | None = None) -> np.ndarray:
    """
    Gaussian theo SIGMA (không phải theo kernel như `core.blur`, vốn nhận kích thước kernel).

    Sigma dưới 0.3 px thì OpenCV cho kernel 1 tap, tức phép đồng nhất — trả thẳng để khỏi tốn
    một lần sao chép, và để `amount → 0` hội tụ đúng về ảnh gốc.

    `dst=img` (tại chỗ) hợp lệ và ĐÃ KIỂM: `cv2.GaussianBlur` dùng đệm dòng riêng bên trong nên
    src == dst cho kết quả `max|Δ| = 0.0` so với bản cấp phát mới. Nó tồn tại vì ở 44.8 MP mỗi
    mảng trung gian là 179 MB.
    """
    if sigma < 0.3:
        return img
    k = int(sigma * 6.0) | 1
    return cv2.GaussianBlur(img, (k, k), sigmaX=sigma, dst=dst,
                            borderType=cv2.BORDER_REPLICATE)


def _dither(shape: tuple, step: float) -> np.ndarray:
    """
    Nhiễu dither TPDF (hiệu hai biến đều) biên độ ±`step`, TẤT ĐỊNH.

    Tất định là bắt buộc chứ không phải tiện tay: nhiễu sinh lại mỗi khung thì hạt BÒ khi kéo
    thanh trượt, và mắt bắt chuyển động nhạy hơn bắt tương phản rất nhiều — đổi một lỗi nhìn
    thấy lấy một lỗi nhìn thấy rõ hơn.
    """
    global _dither_tile
    if _dither_tile is None:
        with _dither_lock:
            if _dither_tile is None:
                g = np.random.default_rng(DITHER_SEED)
                a = g.random((DITHER_TILE, DITHER_TILE), dtype=np.float32)
                b = g.random((DITHER_TILE, DITHER_TILE), dtype=np.float32)
                _dither_tile = (a - b).astype(np.float32)
    h, w = int(shape[0]), int(shape[1])
    ry = int(math.ceil(h / DITHER_TILE))
    rx = int(math.ceil(w / DITHER_TILE))
    return np.tile(_dither_tile, (ry, rx))[:h, :w] * float(step)


def _apply_gain(img: np.ndarray, gain: np.ndarray) -> np.ndarray:
    """Nhân hệ số shading vào cả ba kênh — giữ nguyên sắc độ, chỉ đổi độ sáng."""
    g = gain if img.ndim == 2 else gain[..., None]
    return img * g


# --------------------------------------------------------------------------------------
# Mặt sáng đa thức — dùng chung cho `clean_backdrop` và `unify_lighting`
# --------------------------------------------------------------------------------------


def _basis(h: int, w: int, order: int) -> np.ndarray:
    """
    Ma trận thiết kế đa thức trên toạ độ CHUẨN HOÁ [-1,1]², hình (h·w, số hạng).

    Chuẩn hoá là lý do phép khớp này độc lập độ phân giải: cùng một khung ảnh ở 1600px và 5464px
    cho cùng một hệ số, nên `unify_lighting` không thể lệch giữa preview và export.
    """
    u = np.linspace(-1.0, 1.0, w, dtype=np.float32)[None, :]
    v = np.linspace(-1.0, 1.0, h, dtype=np.float32)[:, None]
    cols = []
    for n in range(order + 1):
        for i in range(n + 1):
            cols.append(((u ** i) * (v ** (n - i))).astype(np.float32))
    return np.stack([np.broadcast_to(c, (h, w)).ravel() for c in cols], axis=1)


def _light_surface(gray: np.ndarray, weight: np.ndarray) -> np.ndarray:
    """
    Mặt "ÁNH SÁNG CỐ Ý" ở lưới `FIT_GRID`: bình phương tối thiểu có trọng số, bậc `POLY_ORDER`.

    `weight` là alpha nền — chỉ pixel nền mới được góp vào phép khớp, nếu không thì khuôn mặt
    (sáng hơn phông rất nhiều) kéo mặt đa thức vồng lên đúng chỗ có người đứng.

    KẸP KẾT QUẢ VÀO DẢI ĐÃ QUAN SÁT. Đa thức bậc 3 được đánh giá TRÊN TOÀN KHUNG, kể cả vùng
    không có dữ liệu (sau lưng chủ thể). Ngoài vùng khớp nó ngoại suy, và ngoại suy đa thức bậc
    3 thì đi rất nhanh ra ngoài [0,1] — một hệ số nhân âm là một pixel âm. Kẹp vào [p1, p99] của
    chính luma nền là chốt chặn rẻ và đúng nghĩa: ánh sáng trên phông không thể nằm ngoài dải
    sáng mà chính tấm phông đó đã cho thấy.
    """
    gh, gw = _grid_shape(gray.shape[:2], FIT_GRID)
    g = _shrink(gray, (gh, gw), fast=True)
    ww = np.clip(_shrink(weight, (gh, gw), fast=True), 0.0, 1.0)

    lo, hi = 0.0, 1.0
    sel = ww > 0.5
    if sel.sum() >= 16:
        q = np.percentile(g[sel], (1.0, 99.0))
        lo, hi = float(q[0]), float(q[1])
        if hi <= lo:
            lo, hi = lo - 0.5 / 255.0, hi + 0.5 / 255.0

    # Nền quá nhỏ ⇒ hệ suy biến. Lùi về mặt HẰNG SỐ, không cố khớp.
    if float(ww.mean()) < MIN_BG_AREA or sel.sum() < 16:
        mean = float((g * ww).sum() / max(ww.sum(), 1e-6)) if ww.sum() > 0 else float(g.mean())
        return np.full((gh, gw), mean, np.float32)

    B = _basis(gh, gw, POLY_ORDER)
    sw = np.sqrt(ww, dtype=np.float32).ravel()
    try:
        coef, *_ = np.linalg.lstsq(B * sw[:, None], g.ravel() * sw, rcond=None)
        surf = (B @ coef).astype(np.float32).reshape(gh, gw)
        if not np.isfinite(surf).all():
            raise ValueError("mặt đa thức không hữu hạn")
    except Exception:
        mean = float((g * ww).sum() / max(ww.sum(), 1e-6))
        return np.full((gh, gw), mean, np.float32)
    return np.clip(surf, lo, hi, out=surf)


# --------------------------------------------------------------------------------------
# Trường nền ở toạ độ chuẩn hoá — thứ ĐÁNG CACHE
# --------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Backdrop:
    """
    Hậu nghiệm lớp NỀN ở lưới làm việc cố định của `segment` (cạnh dài 512).

    Cùng vai trò và cùng hợp đồng với `segment.SkinField`: lưới này KHÔNG mang ý nghĩa pixel của
    ảnh gốc, `alpha()` trải trọn nó lên trọn khung của người gọi, nên nó tương đương một hàm trên
    [0,1]×[0,1] và dùng lại được ở MỌI khổ. Một `Session` giữ một cái cho cả preview lẫn export.

    Đắt: 129–141 ms mỗi ảnh, không phụ thuộc slider, không phụ thuộc khổ người gọi.
    Nhẹ: 512×342 float32 ≈ 0.7 MB.
    """

    bg: np.ndarray          # (h, w) float32 — hậu nghiệm THÔ, chưa kéo giãn
    src_shape: tuple        # (H, W) của ảnh đã sinh ra trường này — chỉ để chẩn đoán

    @property
    def coverage(self) -> float:
        """Tỉ lệ diện tích model coi là nền (ngưỡng 0.5). Bốn ảnh mẫu: 0.188 – 0.357."""
        return float((self.bg > 0.5).mean())

    def alpha(self, shape: tuple, *, guide: np.ndarray | None = None,
              ipd: float | None = None,
              radius_long: float = segment.EDGE_RADIUS_LONG,
              radius_ipd_max: float = segment.EDGE_RADIUS_IPD_MAX,
              eps: float = segment.EDGE_EPS) -> np.ndarray:
        """
        Alpha NỀN float32 0..1 ở khổ `shape` = (H, W) của người gọi.

        Đi qua ĐÚNG `segment.SkinField.alpha` về mặt cơ chế — cùng thứ tự "nội suy trước, kéo
        giãn sau", cùng lưới hệ số 1024, cùng trần bán kính theo IPD. Viết lại ở đây thay vì gọi
        `SkinField.alpha` chỉ vì `SkinField` không mang mặt phẳng nền; mọi con số đều lấy từ
        `segment`, không có tham số nào được dò lại.
        """
        h, w = max(1, int(shape[0])), max(1, int(shape[1]))
        conf = self.bg
        if guide is None:
            return segment._stretch(cv2.resize(conf, (w, h), interpolation=cv2.INTER_LINEAR))
        g = segment._luma(guide)
        if g is None:
            return segment._stretch(cv2.resize(conf, (w, h), interpolation=cv2.INTER_LINEAR))
        if g.shape[:2] != (h, w):
            g = cv2.resize(g, (w, h), interpolation=cv2.INTER_LINEAR)
        ratio = float(radius_long)
        if ipd and ipd > 0:
            ratio = min(ratio, radius_ipd_max * float(ipd) / max(h, w))
        ratio = float(np.clip(ratio, 0.0, 0.02))
        return segment._refine(conf, g, ratio, eps)


def _bg_plane_from(field) -> np.ndarray | None:
    """
    Mặt phẳng nền lấy từ một `segment.SkinField` — NẾU nó mang được.

    `SkinField` nay giữ đủ `face/body/hair/clothes/others` nên đường tắt CHẠY ĐƯỢC THẬT — đo
    02/08: `measure()` có field 0,4 ms thay vì 246 ms, và ảnh ra của cả bốn thanh làm sạch
    phông TRÙNG KHÍT TỪNG PIXEL (0,000/255). Docstring cũ nói "vẫn thiếu others" là nói về
    một bản SkinField đã qua đời — đúng loại ghi chú tả kế hoạch chứ không tả mã đang chạy.

    KHÔNG suy `1 − (face+body+hair)`: lớp `clothes` chiếm tới 35.3% khung trên ảnh mẫu, và bỏ nó
    là làm mờ chính cái áo của mẫu. Xem đầu file.
    """
    if field is None:
        return None
    bg = getattr(field, "bg", None)
    if bg is None:
        bg = getattr(field, "background", None)
    if isinstance(bg, np.ndarray) and bg.ndim == 2 and bg.size > 0:
        return np.asarray(bg, dtype=np.float32)
    clothes = getattr(field, "clothes", None)
    others = getattr(field, "others", None)
    if isinstance(clothes, np.ndarray) and isinstance(others, np.ndarray):
        try:
            acc = (field.face + field.body + field.hair + clothes + others).astype(np.float32)
            return np.clip(1.0 - acc, 0.0, 1.0)
        except Exception:
            return None
    return None


@nha_model.dung("segment")   # mượn segmenter dùng chung của `segment` (HM-AI-13)
def measure(bgr: np.ndarray, *, field=None) -> Backdrop | None:
    """
    Trường nền, tính MỘT LẦN cho mỗi ảnh. `None` nếu không lấy được vì bất cứ lý do gì.

    Truyền `field=` (một `segment.SkinField` đã cache) để tái dùng — SkinField nay mang đủ sáu
    mặt phẳng nên đường tắt chạy thật: 0,4 ms thay vì ~246 ms, ảnh ra trùng khít từng pixel
    (đo 02/08, xem `_bg_plane_from`). `Session.backdrop` dùng đúng đường này khi skinfield ĐÃ
    có sẵn — và chỉ khi đã có sẵn, không ép tính mới chỉ để tiết kiệm đúng bằng số vừa bỏ ra.

    ĐÂY LÀ PHẦN ĐẮT VÀ PHỤ THUỘC ẢNH: 129–141 ms, không đổi theo khổ đầu vào (vì đầu vào luôn
    bị `segment._fit_long_edge` đưa về lưới 512). Nó thuộc về `Session`, không thuộc đường đi
    của một lần kéo slider. Gọi lại mỗi khung là trả 138 ms cho mỗi khung.

    KHÔNG NÉM LỖI, giống hệt `segment.segment()`: thiếu model, ảnh rỗng, mediapipe đổi API — tất
    cả ra `None`, và `apply()` khi đó không đụng vào một pixel nào.
    """
    plane = _bg_plane_from(field)
    if plane is not None:
        return Backdrop(bg=plane, src_shape=tuple(np.shape(bgr)[:2]))

    if bgr is None or not hasattr(bgr, "shape") or bgr.size == 0 or bgr.ndim < 2:
        return None
    seg = segment._get_segmenter()
    if seg is None:
        return None
    try:
        import mediapipe as mp

        small = segment._fit_long_edge(bgr, segment.WORK_LONG_EDGE)
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=segment._as_u8_rgb(small))
        # Khoá quanh CHÍNH lần suy luận — dùng đúng khoá của `segment`, vì đây là ĐÚNG một
        # instance segmenter dùng chung. Khoá riêng ở đây thì hai module vẫn có thể gọi
        # `seg.segment()` đồng thời trên cùng một đồ thị TFLite.
        with segment._infer_lock:
            res = seg.segment(image)
        masks = list(getattr(res, "confidence_masks", None) or [])
        if len(masks) <= segment.OTHERS:
            return None
        v = masks[segment.BACKGROUND].numpy_view()
        v = v[..., 0] if v.ndim == 3 else v
        # `copy=True` bắt buộc: `numpy_view()` trỏ vào bộ đệm C++ được ghi đè ở lần `segment()`
        # sau. Xem ghi chú dài trong `segment.segment()` — cùng cái bẫy, cùng cách chết.
        return Backdrop(bg=np.array(v, dtype=np.float32, copy=True, order="C"),
                        src_shape=tuple(bgr.shape[:2]))
    except Exception:
        return None


# --------------------------------------------------------------------------------------
# Bốn phép — mỗi phép nhận alpha nền đã dựng sẵn, không tự đi tìm mask
# --------------------------------------------------------------------------------------


def _clean_and_unify(img: np.ndarray, gray: np.ndarray, alpha: np.ndarray,
                     clean: float, unify: float) -> np.ndarray:
    """
    Hai thanh đầu, dùng CHUNG một phép khớp đa thức — bật cả hai không tốn gấp đôi.

    `clean` xoá phần dư băng trung (nếp gấp, đường nối, vết xước) và GIỮ mặt đa thức.
    `unify` xoá chính mặt đa thức, chuẩn hoá về mức trung bình có trọng số của nó.

    Cả hai áp bằng phép NHÂN, vì bóng đổ trên một tấm phông là hiện tượng nhân trên hệ số phản
    xạ. Mẫu số có sàn 1/255 và thương số bị kẹp trong [1/4, 4] — xem `GAIN_MAX`.
    """
    surf_small = _light_surface(gray, alpha)

    # ── UNIFY: hệ số nhân dựng TRỌN VẸN ở lưới khớp 256 ────────────────────────────────────
    # `flat / surf` là tỉ số của hai đa thức bậc 3 — một trường trơn tuyệt đối, nên dựng nó ở
    # lưới 256 rồi phóng lên là ĐÚNG chứ không phải xấp xỉ. Bản trước phóng `surf` lên 44.8 MP
    # rồi mới chia ở đó: cùng kết quả, nhưng ba mảng 179 MB và một phép chia 44.8 triệu phần tử
    # để tính một thứ chỉ có 10 bậc tự do.
    unify_gain = None
    if unify > 0.0:
        # Mức tham chiếu = trung bình CÓ TRỌNG SỐ của mặt sáng trên vùng nền. Dùng trung bình
        # chứ không phải max: chuẩn hoá về max là kéo cả tấm phông sáng lên tới chỗ sáng nhất,
        # tức đổi độ sáng tổng thể — người dùng kéo "làm đều ánh sáng" không xin điều đó.
        a_s = _shrink(alpha, surf_small.shape[:2], fast=True)
        wsum = float(a_s.sum())
        ref = float((surf_small * a_s).sum() / wsum) if wsum > 1e-6 else float(surf_small.mean())
        flat = surf_small * (1.0 - float(unify))
        flat += ref * float(unify)
        flat /= np.maximum(surf_small, 1.0 / 255.0)
        unify_gain = _grow(flat, gray.shape[:2])
        del flat, a_s

    target = gray
    if clean > 0.0:
        # Phần dư = tất cả những gì đa thức bậc 3 không tả được. Lọc thông thấp nó ở
        # `CREASE_SIGMA_LONG` để tách "cấu trúc" (nếp, nối, xước) khỏi "hạt" (vân giấy, nhiễu).
        # Chỉ trừ phần cấu trúc — giữ hạt là lý do 100 không ra mảng nhựa.
        #
        # HAI LỚP CHỐNG RÒ, và cả hai đều cần — đo rồi mới biết, không đoán được.
        #
        # Bệnh: một cạnh tóc tối trên phông sáng cho `resid ≈ −0.7`, phép mờ tán nó thành một
        # vành quanh chủ thể, rồi `target = gray − clean·crease` LÀM SÁNG đúng cái vành đó. Đây
        # là "sticker cắt dán" của miền shading.
        #
        # (1) TÍCH CHẬP CHUẨN HOÁ — chỉ lấy mẫu từ pixel nền, cùng công thức với `_blur`.
        # (2) KẸP THEO DẢI NẾP GẤP ĐO ĐƯỢC TRÊN CHÍNH TẤM PHÔNG NÀY — phân vị 0.1/99.9 của
        #     `crease` ở vùng model chắc chắn là nền (α > 0.9). Lập luận: một phép sửa lớn hơn
        #     MỌI nếp gấp thật sự có trên tấm phông thì không phải nếp gấp. Ngưỡng đến từ ảnh,
        #     không từ một con số chọn sẵn.
        #
        # ĐO, bốn ảnh mẫu ở 1600px, clean = 100, 8-bit. "rò" = |Δ| ở α < 0.1; "hiệu lực" = |Δ|
        # trung bình ở α > 0.9, tức phần việc thật sự làm được:
        #
        #     biến thể            rò max              hiệu lực (mean trên nền)
        #     mờ thẳng            23 · 25 · 20 · 25    4.515 · 2.266 · 3.828 · 3.233
        #     + chuẩn hoá         23 · 25 · 19 · 24    4.491 · 2.231 · 3.780 · 3.203
        #     + kẹp  (bản này)     8 ·  3 ·  4 ·  5    4.477 · 2.225 · 3.770 · 3.197
        #
        # Rò giảm 3–8 lần, hiệu lực chỉ mất 0.8–1.5%. Chuẩn hoá một mình gần như không đổi cột
        # `rò max` (vì σ = 1.3 px ở preview, cửa sổ chưa với tới nền thật) nhưng nó kéo p99 của
        # |crease| từ 0.75–0.86 xuống 0.24–0.26, tức nó dọn phần THÂN của phân bố còn phép kẹp
        # dọn phần ĐUÔI. Bỏ cái nào cũng còn nhìn thấy vành sáng.
        #
        # TRƯỜNG NẾP GẤP DỰNG Ở `CREASE_GRID` CỐ ĐỊNH, không ở khổ gốc. Nó là một trường ĐÃ LỌC
        # THÔNG THẤP, nên theo định nghĩa không chứa chi tiết nhỏ hơn bán kính của chính nó —
        # cùng lập luận đã cắt `surf_broad_radius` từ 1443 ms xuống 52 ms ở `freqsep`.
        #
        # Bộ lọc tổng cộng ở khổ xuất 8192: vòng thu-phóng qua lưới 2048 tương đương σ = 1.15 px
        # nguồn, cộng vuông góc với σ = 6.55 px của chính phép Gaussian ⇒ 6.65 px. Bản tính ở
        # khổ gốc là 6.55 px. Chênh 1.5% trên một bán kính lọc — dưới ngưỡng đo được của bất kỳ
        # phép nghiệm thu nào ở đây. Đổi lại: hai phép Gaussian 39-tap trên 44.8 MP thành hai
        # phép 9-tap trên 2.8 MP, và `_pct` chạy trên 2.8 MP thay vì 44.8 MP.
        #
        # MỌI PHÉP LÀ TẠI CHỖ. Ở 44.8 MP một mảng float32 một kênh là 179 MB; bản viết "cho dễ
        # đọc" giữ chín mảng như thế cùng lúc và đẩy RSS đỉnh lên 3.97 GB, đủ để máy bắt đầu
        # swap — đo được: CẢ BỐN nhảy từ 2.6 s (min) lên 8.9 s (median) chỉ vì phân bổ bộ nhớ.
        ch, cw = _grid_shape(gray.shape[:2], CREASE_GRID)
        sigma = CREASE_SIGMA_LONG * max(ch, cw)
        a_c = np.clip(_shrink(alpha, (ch, cw)), 0.0, 1.0)
        w = a_c * a_c
        crease = _shrink(gray, (ch, cw)) - _grow(surf_small, (ch, cw))
        crease *= w
        _gauss(crease, sigma, dst=crease)
        den = _gauss(w, sigma, dst=w)          # `w` không còn cần ⇒ dùng lại chính nó làm đệm
        np.maximum(den, BLUR_DEN_FLOOR, out=den)
        crease /= den
        del den, w
        lim = _pct(crease, a_c > 0.9, (0.1, 99.9), step=1)
        if lim is not None:
            np.clip(crease, float(lim[0]), float(lim[1]), out=crease)
        del a_c

        crease = _grow(crease, gray.shape[:2])
        crease *= float(clean)
        np.subtract(gray, crease, out=crease)
        target = crease                        # `crease` giờ mang giá trị `target`

    if unify_gain is not None:
        if target is gray:
            target = gray * unify_gain
        else:
            target *= unify_gain
        del unify_gain

    gain = np.divide(target, np.maximum(gray, 1.0 / 255.0),
                     out=(target if target is not gray else None))
    np.clip(gain, 1.0 / GAIN_MAX, GAIN_MAX, out=gain)
    # Chỉ cho hệ số tác dụng theo alpha nền: ở chỗ alpha = 0 thì gain hiệu dụng đúng bằng 1.0,
    # nên chủ thể không nhận một phần nghìn nào.
    #
    # Ba phép tại chỗ chứ không `1.0 + alpha * (gain - 1.0)`: ở 44.8 MP mỗi mảng trung gian
    # float32 là 179 MB, và ba mảng thừa là 537 MB đi qua bộ nhớ mà không dùng vào việc gì.
    gain -= 1.0
    gain *= alpha
    gain += 1.0
    return _apply_gain(img, gain)


def _deband(img: np.ndarray, alpha: np.ndarray, amount: float,
            step: float = QUANT_STEP) -> np.ndarray:
    """
    Debanding: lọc thông thấp CÓ CỔNG theo dải động cục bộ, cộng dither ±1 LSB.

    Cổng và phép lọc đều tính ở `DEBAND_GRID` = 512 cố định, nên preview và export dùng đúng
    cùng một nhân và đúng cùng một ngưỡng. Trường trả về đã lọc thông thấp bán kính lớn nên
    phóng nó lên khổ gốc không mất gì — cùng lập luận với `segment._refine`.

    DITHER LÀ PHẦN KHÔNG ĐƯỢC BỎ, và nó cộng ở KHỔ NGƯỜI GỌI chứ không ở lưới 512: lưới lượng
    tử mà nó phải phá là lưới của ẢNH SẼ ĐƯỢC MÃ HOÁ. Xem mục 3 ở đầu file.
    """
    h, w = img.shape[:2]
    gh, gw = _grid_shape((h, w), DEBAND_GRID)
    sigma = DEBAND_SIGMA_LONG * max(gh, gw)

    small = _shrink(img, (gh, gw))
    sm = _gauss(small, sigma)

    # Dải động cục bộ đo ở CÙNG tầm với của phép lọc. Cửa sổ vuông cạnh ~σ: nó phải đo đúng cái
    # vùng mà phép lọc sẽ trộn, nếu không thì cổng mở ở nơi phép lọc sẽ ăn vào chi tiết.
    g_small = _luma(small)
    k = max(3, int(round(sigma)) | 1)
    kern = cv2.getStructuringElement(cv2.MORPH_RECT, (k, k))
    rng = cv2.dilate(g_small, kern) - cv2.erode(g_small, kern)

    # 1 − smoothstep: PHẲNG (dải động vài bậc lượng tử) → 1, CÓ CHI TIẾT → 0.
    flat = 1.0 - _smoothstep((rng / max(step, 1e-9) - DEBAND_RANGE_LO)
                             / (DEBAND_RANGE_HI - DEBAND_RANGE_LO))
    gate = _grow(flat, (h, w))
    gate *= alpha
    gate *= float(amount)

    # `img + (sm − img + dither)·cổng` chứ không `img·(1−g) + sm·g + dither·g`: cùng một biểu
    # thức, nhưng bản này giữ MỘT mảng 3 kênh trung gian thay vì bốn. Ở 44.8 MP mỗi mảng là
    # 537 MB — đây là khác biệt giữa "chạy" và "máy bắt đầu swap".
    #
    # Dither CHỈ ở nơi cổng mở: cộng nhiễu vào chỗ có chi tiết là thêm hạt không ai xin, và cộng
    # ra ngoài mask nền là làm bẩn khuôn mặt bằng chính công cụ sửa phông.
    d = _dither((h, w), DITHER_STEPS * float(step))
    delta = _grow(sm, (h, w))
    if delta is img:
        # CÓ THẬT, không phải phòng xa: với ảnh cạnh dài 8–14 px thì lưới deband trùng khổ ảnh
        # (`_grid_shape` có sàn 8) VÀ σ = 0.02·cạnh < 0.3 px, nên `_shrink` rồi `_gauss` đều đi
        # đường tắt "trả nguyên đầu vào" — `delta` chính là mảng của người gọi, và `delta -= img`
        # ngay dưới sẽ ghi 0 đè lên ảnh gốc. Một dòng kiểm danh tính rẻ hơn nhiều so với việc bắt
        # `_shrink`/`_gauss` luôn sao chép.
        delta = delta.copy()
    delta -= img
    delta += d if img.ndim == 2 else d[..., None]
    delta *= gate if img.ndim == 2 else gate[..., None]
    return img + delta


def _blur_curve(x: float) -> float:
    """
    Thanh trượt 0..1 → PHẦN của bán kính tối đa. Nửa đầu nhẹ, nửa sau mạnh dần (D3).

    `f(x) = (1 − t)·x⁴ + t·x` với `t = BLUR_CURVE_FLOOR`. Hai số hạng, hai việc, không số nào
    thừa: `x⁴` là cái làm nửa đầu nhẹ, `t·x` là cái giữ cho gần như không nấc nào chết.

        thanh    10      25      50      75      100
        f(x)   0.0600  0.1516  0.3250  0.5766  1.0000

    Nửa dưới của thanh nay phủ 0–32.5% bán kính thay vì 0–50%, còn phần tư trên phủ hơn 42%.
    `f(1) = 1` ĐÚNG BẰNG 1, không xấp xỉ: trần `BLUR_MAX_LONG` phải giữ nguyên từng chữ số, nếu
    không thì đường cong lặng lẽ kiêm luôn việc hạ trần — đúng thứ D3 cấm.

    ĐƠN ĐIỆU TRÊN CẢ DẢI: `f'(x) = 4(1−t)x³ + t ≥ t > 0`. Không có nấc nào đi lùi.
    """
    v = float(np.clip(x, 0.0, 1.0))
    t = float(np.clip(_tk("bg_blur_curve_floor", BLUR_CURVE_FLOOR), 0.0, 1.0))
    g = max(1.0, float(_tk("bg_blur_curve_power", BLUR_CURVE_POWER)))
    return (1.0 - t) * v ** g + t * v


def _depth_levels() -> int:
    """Số lớp của thang mờ. Một chỗ đọc duy nhất — `_blur` và `apply` PHẢI dùng cùng con số."""
    return int(np.clip(round(_tk("bg_depth_levels", DEPTH_LEVELS)), 2, 8))


# --------------------------------------------------------------------------------------
# ĐỘ SÂU TRƯỜNG ẢNH THẬT — Depth Anything V2 Small
# --------------------------------------------------------------------------------------
#
# VÌ SAO CÓ MỤC NÀY. Bản trước làm mờ nền ĐỀU một mức, và mắt đọc ra ngay là "một lớp mờ dán
# đè" chứ không phải "chụp bằng khẩu độ mở": ống kính thật cho vòng mờ tỉ lệ với |1/z − 1/z_nét|,
# nên bức tường sau lưng mẫu và cái cây cách đó mười mét KHÔNG mờ bằng nhau. Đại ca chốt
# 01/08/2026 (mục D1) sau khi xem bản mờ-đều: "thêm model đọc độ sâu thật".
#
# VÌ SAO MODEL NÀY TRẢ ĐÚNG THỨ CẦN. Depth Anything V2 xuất ĐỘ SÂU NGHỊCH ĐẢO tương đối
# (disparity, càng LỚN càng GẦN) — và vòng mờ của một ống kính mỏng tỉ lệ TUYẾN TÍNH với hiệu
# hai độ sâu nghịch đảo. Nghĩa là không cần dựng lại thang mét: hiệu số thô của model ĐÃ tỉ lệ
# với bán kính mờ vật lý. Đây là lý do một model "độ sâu tương đối" đủ dùng cho việc này trong
# khi nó không đủ để đo khoảng cách.
#
# GIẤY PHÉP — PHẢI LÀ BẢN SMALL. Chỉ Small mang Apache-2.0; Base/Large/Giant đều CC-BY-NC-4.0.
# Xem chú thích dài ở `bootstrap.DEPTH`. Đừng "nâng cấp" cho nét hơn: không ai NHÌN bản đồ này.

_DEPTH_MODEL = Path(__file__).resolve().parents[1] / "models" / "depth_anything_v2_small.onnx"

#: Chuẩn hoá ImageNet, thứ tự RGB — đúng bộ số model được huấn luyện cùng. Sai bộ này thì model
#: VẪN CHẠY và vẫn ra một bản đồ trông hợp lý, chỉ sai; loại hỏng im lặng mà `subject.py` đã ghi.
_DEPTH_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
_DEPTH_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)

_depth_session = None
_depth_tried = False
_depth_lock = threading.Lock()
_DEPTH_CACHE: "dict[tuple, np.ndarray]" = {}



def _depth_get():
    """
    Phiên ONNX của model độ sâu, nạp MỘT LẦN, có khoá. `None` nếu không nạp được vì bất cứ lý do.

    `_depth_tried` chặn thử lại: thiếu model thì mỗi lần kéo slider sẽ tốn một lần dò đĩa và một
    lần dựng `InferenceSession` hỏng — và người dùng kéo hàng chục lần liên tiếp. Cùng cơ chế và
    cùng lý do với `subject._get()`.
    """
    global _depth_session, _depth_tried
    with _depth_lock:
        if _depth_tried:
            return _depth_session
        _depth_tried = True
        if not _DEPTH_MODEL.is_file():
            return None
        try:
            import onnxruntime as ort

            so = ort.SessionOptions()
            so.log_severity_level = 3
            # CHỈ CPU, cùng lý do đã ghi ở `subject._get()`: CoreMLExecutionProvider giết tiến
            # trình im lặng giữa lúc biên dịch đồ thị.
            _depth_session = ort.InferenceSession(str(_DEPTH_MODEL), so,
                                                  providers=["CPUExecutionProvider"])
        except Exception:
            _depth_session = None
        return _depth_session


def reset() -> None:
    """Thả phiên Depth Anything + cờ «đã thử» (HM-AI-13, làn R 26/09) — lượt sau nạp lại. Bản đồ đã tính nằm ở
    `_DEPTH_CACHE` (trần `_DEPTH_CACHE_MAX` ô, byte đếm ở `ngoai_session_bytes`), không mất."""
    global _depth_session, _depth_tried
    with _depth_lock:
        _depth_session = None
        _depth_tried = False


def _depth_key(bgr: np.ndarray) -> tuple:
    """
    Khoá bộ nhớ đệm: khổ ảnh + băm một mẫu THƯA của chính nội dung.

    KHÔNG dùng `id()` — `apply()` nhận một mảng mới mỗi lần kéo slider. Không dùng cả ảnh —
    băm 45 MP là 537 MB đi qua bộ nhớ. Lấy mẫu sao cho luôn còn ~`_DEPTH_KEY_LONG` px cạnh dài:
    đo 0.16 ms trên ảnh 5464×8192, so với 234 ms một lần chạy model.

    Mẫu thưa CÓ THỂ trùng nhau giữa hai ảnh khác nhau ở đúng những pixel không được lấy — nhưng
    hai ảnh như thế cũng cho cùng một bản đồ độ sâu ở lưới 392², nên trùng khoá là trùng đúng.
    """
    h, w = int(bgr.shape[0]), int(bgr.shape[1])
    step = max(1, max(h, w) // int(_DEPTH_KEY_LONG))
    sub = np.ascontiguousarray(bgr[::step, ::step])
    return (h, w, step, sub.shape, hash(sub.tobytes()))


@nha_model.dung("background")
def depth_map(bgr: np.ndarray) -> np.ndarray | None:
    """
    Độ sâu NGHỊCH ĐẢO tương đối ở lưới `DEPTH_INPUT`², float32, càng LỚN càng GẦN.

    Trả ở khổ MODEL chứ không ở khổ người gọi, đúng lý do `subject.detect()` đã ghi: giá trị này
    được dùng lại cho cả preview 1600px lẫn xuất 8192px, và nó là một trường TRƠN nên kéo giãn
    lên là đúng về toán (cùng lập luận `FIT_GRID`/`BLUR_GRID`).

    ĐO TRÊN MÁY NÀY (M1 Pro, CPU, demo_train_7 5464×8192): 234–250 ms một lần, rồi trúng đệm.

    KHÔNG NÉM. Thiếu model, onnxruntime đổi API, ảnh 1×1 — tất cả ra `None`, và người gọi quay
    về phép mờ ĐỀU như trước.
    """
    if bgr is None or not hasattr(bgr, "shape") or bgr.ndim != 3 or bgr.size == 0:
        return None
    sess = _depth_get()
    if sess is None:
        return None
    try:
        key = _depth_key(bgr)
        hit = _DEPTH_CACHE.get(key)
        if hit is not None:
            return hit

        n = int(DEPTH_INPUT)
        src = np.asarray(bgr, dtype=np.float32)
        # ── THU NHỎ TRƯỚC, MỌI PHÉP TOÀN KHUNG SAU ─────────────────────────────────────
        # Đo trên demo_train_7 ở khổ xuất 44.8 MP, và ba con số này là lý do khối dưới trông
        # rườm rà hơn `np.clip(...)` một dòng:
        #     np.clip trên 44.8 MP                        1182 ms
        #     cv2.resize AREA thẳng 5464 → 392             886 ms
        #     cv2.resize AREA 5464 → 1568 rồi → 392    199 + 2 ms
        # Tức bản một dòng trả 2.1 GIÂY cho hai phép mà bản này làm trong 0.2 s. `np.clip` và
        # phép chia 255 đều là hàm ĐƠN ĐIỆU TỪNG PIXEL còn `resize` là trung bình có trọng số
        # dương, nên đổi thứ tự không đổi kết quả quá một sai số làm tròn — trừ đúng phần bị
        # kẹp, mà phần đó vốn là giá trị ngoài dải hợp lệ.
        #
        # `INTER_AREA` chứ không `INTER_LINEAR`: thu 5464 → 392 là hệ số 14, và lấy mẫu điểm ở
        # hệ số đó chỉ đọc 1/196 số pixel — đủ để một cái áo sọc biến thành moiré và model đọc
        # ra một mặt phẳng nghiêng không có thật. Bậc trung gian giữ mỗi lượt trong hệ số 4,
        # nơi `INTER_AREA` còn chạy trên đường nhanh của nó.
        if max(src.shape[0], src.shape[1]) > 4 * n:
            src = cv2.resize(src, (4 * n, 4 * n), interpolation=cv2.INTER_AREA)
        small = cv2.resize(src, (n, n), interpolation=cv2.INTER_AREA)
        if float(small.max()) > 1.5:              # người gọi có thể đưa u8 đã đổi kiểu
            small = small / 255.0
        np.clip(small, 0.0, 1.0, out=small)
        x = ((small[:, :, ::-1] - _DEPTH_MEAN) / _DEPTH_STD)
        x = np.ascontiguousarray(x.transpose(2, 0, 1)[None], dtype=np.float32)
        with _depth_lock:
            out = sess.run(None, {sess.get_inputs()[0].name: x})[0]
        d = np.asarray(out, dtype=np.float32)
        d = d[0] if d.ndim == 3 else (d[0, 0] if d.ndim == 4 else d)
        if d.ndim != 2 or d.size == 0 or not _finite(d):
            return None
        d = np.ascontiguousarray(d, dtype=np.float32)
        if len(_DEPTH_CACHE) >= _DEPTH_CACHE_MAX:
            _DEPTH_CACHE.pop(next(iter(_DEPTH_CACHE)))
        _DEPTH_CACHE[key] = d
        return d
    except Exception:
        return None


def depth_scale(depth: np.ndarray | None, alpha: np.ndarray, amount: float,
                shape: tuple) -> np.ndarray | None:
    """
    Bản đồ HỆ SỐ BÁN KÍNH 0..1 ở khổ `shape`. `None` ⇒ người gọi mờ đều như cũ.

    `alpha` là alpha NỀN ở khổ `shape` (0 = chủ thể). `amount` là núm `blur_depth`/100.

    BA BƯỚC, MỖI BƯỚC MỘT LÝ DO:

      1 MẶT PHẲNG LẤY NÉT = TRUNG VỊ độ sâu của vùng CHẮC CHẮN là chủ thể (`alpha < 1 −
        DEPTH_SUBJECT_MIN`). Đây là định nghĩa của ảnh chân dung: ống kính nét ở mặt người.
        Trung vị chứ không trung bình vì tóc bay và viền vai nằm ở độ sâu của NỀN.

      2 VÒNG MỜ ∝ |disp_nét − disp|, KẸP SÀN 0. Kẹp sàn vì thứ ở GẦN hơn chủ thể (tay đưa ra
        trước, một cành lá tiền cảnh) mà bị làm mờ theo cùng công thức thì nó mờ ĐÚNG BẰNG một
        vật ở xa tương đương — về vật lý thì đúng, nhưng ở đây `alpha` đã coi nó là nền, và một
        tiền cảnh mờ bằng hậu cảnh là thứ trông sai hơn hẳn một tiền cảnh nét.

      3 CHUẨN HOÁ VỀ PHÂN VỊ `DEPTH_FAR_PCTL` CỦA VÙNG NỀN, không về max. Nhờ vậy phần nền XA
        NHẤT vẫn nhận trọn bán kính của thanh trượt — tức bật độ sâu KHÔNG làm thanh trượt yếu
        đi, nó chỉ lấy bớt của phần nền GẦN. Chia cho max thì một pixel ngoại lai ở mép khung
        kéo tụt cả bức.

    `amount` trộn tuyến tính về 1.0: `q = 1 + (q − 1)·amount`. Ở `amount = 0` trả về đúng mảng
    hằng 1.0, và người gọi phát hiện chuyện đó rồi đi đường mờ đều CŨ — trùng bit bản trước.
    """
    if depth is None or float(amount) <= 0.0:
        return None
    try:
        h, w = max(1, int(shape[0])), max(1, int(shape[1]))
        d = cv2.resize(np.asarray(depth, dtype=np.float32), (w, h),
                       interpolation=cv2.INTER_LINEAR)
        a = np.asarray(alpha, dtype=np.float32)
        if a.shape[:2] != (h, w):
            a = cv2.resize(a, (w, h), interpolation=cv2.INTER_LINEAR)

        subj = a < (1.0 - float(DEPTH_SUBJECT_MIN))
        if subj.sum() < 16:
            # Không có chủ thể đáng kể (ảnh chỉ có phông, hoặc mask hỏng): lấy mặt phẳng nét là
            # thứ GẦN NHẤT trong khung. Vẫn ra một trường hợp lý thay vì chia cho rác.
            focus = float(np.percentile(d, DEPTH_FAR_PCTL))
        else:
            focus = float(np.median(d[subj]))

        coc = np.maximum(focus - d, 0.0)
        bg = a > 0.5
        ref = float(np.percentile(coc[bg] if bg.sum() >= 16 else coc, DEPTH_FAR_PCTL))
        if not (ref > 1e-6):
            # Cả khung cùng một độ sâu (phông giấy phẳng chụp thẳng) ⇒ không có gì để phân lớp.
            return None
        q = np.clip(coc * (1.0 / ref), 0.0, 1.0)
        m = float(np.clip(amount, 0.0, 1.0))
        if m < 1.0:
            q = 1.0 + (q - 1.0) * m
        return q.astype(np.float32, copy=False)
    except Exception:
        return None


def _bg_grain(img: np.ndarray, weight: np.ndarray, amount: float) -> np.ndarray:
    """
    Trả HẠT về vùng nền vừa bị làm mờ. `weight` 0..1 = "pixel này mất hạt bao nhiêu".

    DÙNG LẠI `noise.add`, KHÔNG DỰNG BỘ THỨ HAI — và đó không phải chuyện gọn gàng mà là chuyện
    ĐÚNG: `noise.py` đã giải xong ba thứ mà một bản chép lại sẽ làm sai. (1) cỡ ô lưới quy về mốc
    1600 px nên hạt trông cùng cỡ ở preview và ở khổ xuất; (2) seed suy từ KÍCH THƯỚC ảnh nên
    kéo thanh trượt không làm hạt bò; (3) độ lệch chuẩn được chuẩn hoá về đúng biên độ đặt ra,
    sau khi đã qua phép nắn và phép phóng từ lưới thưa.

    Sinh hạt trên một mảng KHÔNG (một kênh) rồi cộng vào, thay vì `noise.add(img) − img`: hai
    cách cho cùng trường hạt ở loại `mono` (không có mặt nạ độ sáng), nhưng cách này giữ MỘT
    mảng một kênh thay vì hai mảng ba kênh — 179 MB thay vì 1.07 GB ở khổ 45 MP.

    HẠT NÀY TRÙNG PHA với thanh grain toàn ảnh (`noise._seed` chỉ nhìn h, w). Đó là điều mong
    muốn: hai lớp hạt lệch pha nằm cạnh nhau đọc ra là hai tấm ảnh, còn trùng pha thì đọc ra là
    một tấm.
    """
    if float(amount) <= 0.0:
        return img
    try:
        from .params import NoiseParams

        h, w = int(img.shape[0]), int(img.shape[1])
        # `grain_amount` của `noise` quy về `noise.GRAIN_SIGMA`; quy đổi để trần ở đây là
        # `BG_GRAIN_MAX` chứ không phải trần của thanh grain toàn ảnh.
        gmax = max(0.0, float(_tk("bg_grain_max", BG_GRAIN_MAX * 255.0)) / 255.0)
        scale = float(np.clip(amount, 0.0, 1.0)) * gmax / float(noise.GRAIN_SIGMA)
        p = NoiseParams(grain_amount=float(np.clip(scale, 0.0, 1.0)) * 100.0,
                        grain_kind=BG_GRAIN_KIND)
        if not noise.adds(p):
            return img
        g = noise.add(np.zeros((h, w, 1), dtype=np.float32), p)
        if not _finite(g):
            return img
        if img.ndim == 2:
            # Ảnh XÁM. `noise.add` luôn trả (h, w, 1) vì nó nhận (h, w, 1); cộng thẳng vào một
            # mảng (h, w) thì numpy căn trục từ PHẢI sang và ra hình dạng vô nghĩa (hoặc ném),
            # chứ không phải "cộng từng pixel" như đọc thoáng qua. `apply()` có khai nhận ảnh
            # xám, nên nhánh này là đường chạy thật chứ không phải phòng xa.
            return img + g[..., 0] * weight
        return img + g * weight[..., None]
    except Exception:
        return img


def _blur_grid(long_edge: int, ratio: float) -> int:
    """
    Cạnh dài của lưới mờ.

    Lưới được chọn để sigma luôn ~`BLUR_SIGMA_PX`, nên nhân Gaussian gần như hằng số bất kể
    người dùng kéo tới đâu — chi phí không tăng theo bán kính. Trần `BLUR_GRID` giữ cho preview
    (1600) và export (5464) rơi vào ĐÚNG cùng một lưới ở mọi giá trị thanh trượt, vì cả hai đều
    lớn hơn trần. Đây là chỗ hợp đồng preview=export của thanh này được đóng lại.

    CHỈ TRẢ VỀ LƯỚI, KHÔNG TRẢ SIGMA. Bản trước trả luôn `ratio · grid`, và nó sai với ảnh nhỏ:
    `_grid_shape` có sàn riêng và có trần "không lớn hơn ảnh", nên một ảnh 10 px nhận lưới thật
    là 10 trong khi hàm này đã hứa 128 — sigma bị thổi lên 12.8 lần. Người gọi phải tính sigma
    từ lưới THẬT sau khi `_grid_shape` chốt. Với ảnh preview/export bình thường hai con số trùng
    nhau, nên chỗ này chỉ đổi hành vi ở đúng ca hỏng.
    """
    want = BLUR_SIGMA_PX / max(ratio, 1e-6)
    return int(np.clip(round(want), 128, min(BLUR_GRID, max(128, long_edge))))


def _disc_gauss_kernel(sigma: float, mix: float) -> np.ndarray:
    """
    Nhân 2D = pha trộn Gaussian ↔ ĐĨA, cùng phương sai, đã chuẩn hoá tổng 1.

    Đĩa là ảnh của khẩu độ — đó là toàn bộ lý do một điểm sáng chói ngoài tiêu cự hiện ra thành
    một VÒNG TRÒN có mép chứ không phải một vệt mờ. `mix` = 0 trả về Gaussian rời rạc (giống hệt
    đường tách chiều, chỉ để dùng chung một đường mã), `mix` = 1 trả về đĩa thuần.

    Bán kính đĩa bám `BLUR_DISC_OVER_SIGMA` nên hai đầu thanh trượt có CÙNG phương sai — người
    dùng kéo "hình khẩu độ" không thấy ảnh mờ thêm.

    Nửa bề rộng lấy theo `3σ` (đuôi Gaussian) chứ không theo `R = 2σ`: cắt Gaussian ở 2σ bỏ mất
    4.6% khối lượng, và phần bị bỏ nằm hết ở vành ngoài nên nó thu bán kính hiệu dụng lại — tức
    lại thành thanh "hình khẩu độ" kiêm thanh "độ mờ", đúng cái vừa tránh.

    Mép đĩa được KHỬ RĂNG CƯA bằng chính độ phủ diện tích (`R + ½ − |r|` kẹp về 0..1) chứ không
    bằng một ngưỡng cứng: đĩa răng cưa ở R = 16 px có mép lởm chởm ±1 px, và mép đó nhân bản
    thành viền lởm chởm quanh MỌI điểm sáng trong khung.

    BÁN KÍNH ĐƯỢC HIỆU CHUẨN LẠI, KHÔNG LẤY THẲNG `2σ`, VÀ KHÔNG NHẮM VÀO `σ²` LÝ THUYẾT.

    Hai sai lệch cộng lại, cả hai đều nhỏ và cả hai đều đi vào đúng chỗ người dùng cảm nhận là
    "kéo thanh dáng mà ảnh mờ thêm":
      · vành khử răng cưa của đĩa nằm ở ngoài cùng, nơi `r²` lớn nhất, nên nó KÉO phương sai LÊN
        — ở σ = 8, đĩa vẽ đúng R = 2σ cho 67.6 thay vì 64.0, lệch +5.6%;
      · Gaussian rời rạc CẮT ở 3σ thì mất đuôi, nên nó cho 62.6, lệch −2.2%.
    Nhắm đĩa vào `σ²` lý thuyết là để lại đúng 2.2% chênh giữa hai đầu thanh trượt. Nên đích là
    phương sai ĐO ĐƯỢC của chính nhân Gaussian đang dùng — hai đầu khớp nhau theo định nghĩa.

    Phương sai tỉ lệ `R²` nên bước Newton `R ← R·√(đích/var)` hội tụ sau một vòng.
    """
    r = int(max(1, round(3.0 * sigma)))
    n = 2 * r + 1
    y, x = np.mgrid[-r:r + 1, -r:r + 1].astype(np.float32)
    r2 = x * x + y * y
    g = np.exp(-r2 / (2.0 * sigma * sigma), dtype=np.float32)
    g /= float(g.sum())

    m = float(np.clip(mix, 0.0, 1.0))
    if m <= 0.0:
        return g

    target = float((g * r2).sum()) / 2.0               # phương sai MỖI TRỤC của nhân Gaussian
    if not (target > 0.0):
        return g
    dist = np.sqrt(r2)
    rad = BLUR_DISC_OVER_SIGMA * sigma
    d = None
    for _ in range(3):
        d = np.clip(rad + 0.5 - dist, 0.0, 1.0).astype(np.float32)
        tot = float(d.sum())
        if tot <= 0.0:
            return g
        var = float((d * r2).sum()) / tot / 2.0
        if var <= 0.0:
            return g
        step = math.sqrt(target / var)
        if abs(step - 1.0) < 1e-4:
            break
        rad *= step
    d = d / float(d.sum())
    k = (1.0 - m) * g + m * d
    return np.ascontiguousarray(k / float(k.sum()), dtype=np.float32)


def _blur_conv(img: np.ndarray, sigma: float, kernel: np.ndarray | None) -> np.ndarray:
    """Một lượt tích chập: Gaussian tách chiều (rẻ) hoặc nhân 2D dựng sẵn (có dáng khẩu độ)."""
    if kernel is None:
        return _gauss(img, sigma)
    return cv2.filter2D(img, -1, kernel, borderType=cv2.BORDER_REPLICATE)


def _blur(img: np.ndarray, alpha: np.ndarray, amount: float,
          *, bokeh: float = 0.0, highlights: float = 0.0,
          depth: np.ndarray | None = None) -> np.ndarray:
    """
    Độ sâu trường ảnh giả — tích chập CHUẨN HOÁ, ghép ở khổ gốc với alpha sắc nét.

    ĐO TRÊN CA DỰNG RIÊNG ĐỂ PHÁ (1200×800, chủ thể trắng 1.0 trên nền 0.05, alpha lý tưởng —
    không lẫn sai số mask, σ = 2% cạnh dài = 24 px). Đo độ sáng TRUNG BÌNH của NỀN trong hai
    vành ngoài biên chủ thể; nền đúng phải giữ nguyên 0.0500:

        cách làm                              vành 0–1σ           vành 1–3σ
        mờ(ảnh)·α + ảnh·(1−α)  (ngây thơ)   0.3277  +555%      0.0825  +64.9%
        mờ(ảnh·w)/mờ(w),  w = α             0.0500   −0.0%      0.0500   −0.0%
        mờ(ảnh·w)/mờ(w),  w = α^4           0.0500   −0.0%      0.0500   −0.0%
        `_blur()` đủ bộ (bản này)           0.0527   +5.5%      0.0504   +0.8%

    Hàng đầu LÀ cái "sticker cắt dán": ngay sát chủ thể, nền sáng lên gấp 6.5 lần vì màu trắng
    của chủ thể bị kéo ra ngoài. Tích chập chuẩn hoá đưa sai số về đúng 0. Phần dư 5.5% của bản
    đủ bộ đến từ vòng thu-phóng qua lưới cố định (xem `_blur_grid`), không phải từ rò màu.

    Với alpha LÝ TƯỞNG thì w = α và w = α^4 cho cùng kết quả — đúng như phải thế, vì không có
    pixel nào ở giữa. Số mũ 4 tồn tại cho alpha THẬT, nơi cả một dải sợi tóc nằm ở α≈0.5; ở đó
    nó cắt tiếng nói của dải chuyển tiếp đi 16 lần. Xem `BLUR_SOURCE_POWER`.

    BIÊN CHỦ THỂ CÒN SẮC KHÔNG — phép thử trực tiếp, lát cắt ngang cạnh chủ thể ở cùng ca trên:
    bước lớn nhất trên lát cắt là 0.949, ảnh gốc là 0.950. Tức cạnh giữ 99.9% độ dốc. Nếu ghép
    bằng alpha đã bị làm mờ theo phép mờ hậu cảnh thì con số này tụt xuống dưới 0.3 và mắt đọc
    ra là "viền đôi quanh vai".

    ==============================================================================================
    GỠ TRỘN Ở DẢI CHUYỂN TIẾP — VÌ SAO `ảnh·(1−α) + nền_mờ·α` VẪN CHƯA ĐỦ
    ==============================================================================================
    Ba lớp ở trên chặn được màu CHỦ THỂ rò ra nền. Chiều ngược lại vẫn hở, và nó là chiều mà mắt
    bắt được: màu nền CŨ, CHƯA MỜ, còn dính trong chính pixel sợi tóc.

    Một pixel ở dải chuyển tiếp là một hỗn hợp có sẵn:  I = F·(1−α) + B·α  (α = alpha NỀN).
    Kết quả ĐÚNG phải là                                O = F·(1−α) + nền_mờ·α,
    tức                                                 O = I + (nền_mờ − B)·α.

    Công thức cũ thay `B` bằng chính `I`. Khai triển ra thì hệ số của F là **(1−α)²** thay vì
    (1−α) — ở α = 0.5 sợi tóc chỉ còn MỘT NỬA độ đậm đáng có, và đúng phần thiếu đó được lấp bằng
    màu nền cũ còn NÉT. Đây chính là "viền người bị hút màu nền vào".

    Nên bản này ước lượng `B` bằng một tích chập chuẩn hoá THỨ HAI, cùng trọng số `w` nhưng bán
    kính nhỏ hơn hẳn (`BLUR_FILL_SIGMA_FRAC`) — và chỉ gỡ phần TẦN SỐ THẤP của nó, xem khối
    "ƯỚC LƯỢNG `ảnh − B`" dưới đây để biết vì sao "chỉ tần số thấp" không phải là làm nửa vời.

    ĐỢT 2 (01/08/2026) — BIÊN ĐỘ CỦA PHÉP GỠ ĐƯỢC TỰ HIỆU CHUẨN. Bản đợt 1 nhân số hạng sửa với
    một CỔNG theo alpha (`BLUR_UNMIX_LO/HI`), và đo ra được rằng chính cái cổng đó giữ lại 15%
    độ đậm còn thiếu, dồn hết vào dải sợi tóc MẢNH nhất. Nay hệ số được ĐO thay vì đoán — toàn
    bộ lập luận, bảng số theo từng dải s, và lý do bỏ cổng nằm ở `BLUR_UNMIX_EPS`.

    ĐO BÁN TỔNG HỢP — alpha THẬT (BiRefNet + matting trên demo_train_7 @1600px), F và B DỰNG nên
    nên biết trước: F = chính ảnh đó, B = sọc dọc 0.2/0.8 chu kỳ 10 px, I = F·s + B·(1−s). Đo
    trong dải 0.1 < s < 0.9 (19 063 px = 1.12% khung, s trung bình 0.4950):

        thanh mờ    hệ số của F                    nền cũ CÒN NÉT lem   quầng chủ thể ra nền
                    đợt 1  →  đợt 2   lý tưởng     đợt 1 → đợt 2        đợt 1 → đợt 2
        10        0.4425 → 0.4885     0.4950      19.02% → 18.58%     0.0108 → 0.0108
        30        0.4515 → 0.4869     0.4950      19.10% → 19.44%     0.0073 → 0.0075
        60        0.4542 → 0.4823     0.4950      18.54% → 18.59%     0.0055 → 0.0056
        100       0.4566 → 0.4809     0.4950      18.39% → 18.39%     0.0046 → 0.0048

    Đọc ra: sợi tóc giữ **89–92% → 97–99%** độ đậm đáng có. Hai cột còn lại là hai con số PHẢI
    CANH, không phải hai con số để khoe — bản gỡ trộn ĐẦU TIÊN (ước lượng `B` rồi trừ ở khổ gốc)
    đẩy "nền cũ còn nét lem" lên 74% tương đối, tức chữa một lỗi bằng cách gây một lỗi khác. Đợt
    này lem nhích tối đa +0.34 điểm phần trăm (thanh 30) và quầng +0.0002.

    ==============================================================================================
    `depth` — BẢN ĐỒ HỆ SỐ BÁN KÍNH, TỪ ĐỘ SÂU THẬT
    ==============================================================================================
    `None` ⇒ mờ ĐỀU một mức, đúng đường cũ, TRÙNG BIT. Có thì mỗi pixel nhận bán kính riêng
    `q·σ`, và cách dựng là một THANG `DEPTH_LEVELS` lớp chứ không phải một phép mờ biến thiên:
    tích chập với nhân thay đổi theo pixel không tách chiều được, và nó cũng phá luôn phép chuẩn
    hoá (`mờ(ảnh·w)/mờ(w)` chỉ đúng khi hai vế dùng CÙNG một nhân).

    Thang được dựng NỐI TIẾP: lớp k+1 = mờ thêm lớp k, vì hai Gaussian nối nhau cho sigma
    `√(σ₁² + σ₂²)`. Nhờ vậy tổng công tích chập là `σ·(1 + √3 + √5)/3 = 1.55·σ` thay vì
    `σ·(1 + 2 + 3)/3 = 2·σ` nếu dựng từng lớp từ đầu.

    LỚP 0 KHÔNG PHẢI `src` TRÊN LƯỚI MÀ LÀ CHÍNH `img` Ở KHỔ GỐC. Nghe vụn vặt, nhưng nó là chỗ
    một vùng nền GẦN (q = 0) sống hay chết: `src` là ảnh đã thu về lưới ≤1024 rồi phóng lại, tức
    đã mất mọi chi tiết dưới 5.3 px ở khổ xuất. Trộn tới lớp đó ở q = 0 là làm mờ đúng cái vùng
    mà độ sâu vừa nói là "đừng mờ". Nên phần q < 1/(N−1) được trộn Ở KHỔ GỐC, giữa `img` và lớp
    1 đã phóng lên — ở q = 0 thì `delta` bằng 0 TUYỆT ĐỐI.

    ==============================================================================================
    `bokeh` VÀ `highlights` — HAI THỨ TÁCH RA KHỎI "ĐỘ MỜ"
    ==============================================================================================
    `bokeh`      dáng nhân: Gaussian ↔ đĩa, CÙNG phương sai. Xem `_disc_gauss_kernel`.
    `highlights` mờ trong miền `v^p`. Trung bình cộng làm một chấm sáng nhỏ tan thành xám; trung
                 bình luỹ thừa giữ năng lượng của nó lại. p = 1 (mặc định) là bản cũ, không đổi
                 một bit nào.

    Cả hai mặc định 0, nên preset cũ cho ra ẢNH Y HỆT.
    """
    long_edge = max(img.shape[:2])
    ratio = BLUR_MAX_LONG * float(amount)
    gh, gw = _grid_shape(img.shape[:2], _blur_grid(long_edge, ratio))
    # Sigma tính từ lưới THẬT, không từ lưới đã xin — xem `_blur_grid`.
    sigma = ratio * max(gh, gw)

    a_small = np.clip(_shrink(alpha, (gh, gw)), 0.0, 1.0)
    w = a_small
    for _ in range(int(BLUR_SOURCE_POWER) - 1):
        w = w * a_small

    src = _shrink(img, (gh, gw))
    w3 = w if src.ndim == 2 else w[..., None]

    # ── MIỀN LUỸ THỪA ───────────────────────────────────────────────────────────────────────
    # Kẹp sàn 0 TRƯỚC khi luỹ thừa: pipeline chưa clip tới bước 12 nên `src` có thể âm, và
    # (−0.01)^2.2 là NaN. Chỉ kẹp khi p > 1 — ở p = 1 phải trùng bit bản cũ, kể cả ở giá trị âm.
    p = 1.0 + (BLUR_HIGHLIGHT_POWER - 1.0) * float(np.clip(highlights, 0.0, 1.0))
    if p > 1.0:
        src = cv2.pow(np.maximum(src, 0.0), p)

    # ── THANG LỚP MỜ (chỉ khi có bản đồ độ sâu) ─────────────────────────────────────────────
    # `q_small` là hệ số bán kính trên LƯỚI. Dựng nó trước phép tích chập vì lớp cuối của thang
    # CHÍNH LÀ `filled` của đường mờ đều — không có phép mờ nào phải chạy hai lần.
    q_small = None
    if depth is not None:
        qq = np.asarray(depth, dtype=np.float32)
        if qq.shape[:2] != alpha.shape[:2]:
            qq = cv2.resize(qq, (alpha.shape[1], alpha.shape[0]),
                            interpolation=cv2.INTER_LINEAR)
        q_small = np.clip(_shrink(qq, (gh, gw)), 0.0, 1.0)

    kern = _disc_gauss_kernel(sigma, bokeh) if float(bokeh) > 0.0 and sigma >= 0.3 else None

    def _fill(nu, de):
        """Một lớp tích chập chuẩn hoá đã dọn mẫu số. Dùng chung cho đường đều và cho thang."""
        de3 = de if src.ndim == 2 else de[..., None]
        f = nu / np.maximum(de3, BLUR_DEN_FLOOR)
        # Sâu trong chủ thể cửa sổ không chạm được nền nào ⇒ thương số vô nghĩa. Ở đó alpha ghép
        # ≈ 0 nên giá trị không đi tới đâu, nhưng vẫn phải HỮU HẠN và trong dải: một NaN ở đây sẽ
        # lan ra cả bán kính kernel ở bất kỳ phép lọc nào phía sau.
        bad = de3 < BLUR_DEN_FLOOR
        return np.where(bad, src, f) if bad.any() else f

    if q_small is None:
        num = _blur_conv(src * w3, sigma, kern)
        den = _blur_conv(w, sigma, kern)
        filled = _fill(num, den)
    else:
        # THANG NỐI TIẾP: lớp k mang sigma tích luỹ `k/(N−1)·σ`, và bước từ lớp k sang k+1 chỉ
        # tốn `σ·√((k+1)² − k²)/(N−1)` vì hai Gaussian nối nhau cộng PHƯƠNG SAI. Với N = 4 tổng
        # công là 1.55·σ thay vì 2·σ nếu dựng lại mỗi lớp từ đầu.
        n = _depth_levels()
        num, den = src * w3, w
        t = q_small * (n - 1.0)
        filled = None
        for k in range(1, n):
            stp = sigma * math.sqrt(float(k * k - (k - 1) * (k - 1))) / (n - 1.0)
            kk = _disc_gauss_kernel(stp, bokeh) if kern is not None and stp >= 0.3 else None
            num = _blur_conv(num, stp, kk)
            den = _blur_conv(den, stp, kk)
            lvl = _fill(num, den)
            if filled is None:
                filled = lvl                       # lớp 1 là nền của phép nội suy
                continue
            # NỘI SUY LUỸ TIẾN, không bảng chỉ số: trộn dần lên lớp k với trọng số
            # `clip(t − (k−1), 0, 1)`. Ở `t = k` thì mọi trọng số tới k bằng 1 và các trọng số
            # sau bằng 0, nên kết quả đúng bằng lớp k — tức nó TRÙNG với cách tra bảng, mà không
            # cấp phát một mặt nạ bool khổ lưới cho mỗi lớp.
            f = np.clip(t - (k - 1.0), 0.0, 1.0)
            lvl -= filled
            lvl *= f if src.ndim == 2 else f[..., None]
            filled = filled + lvl
        del num, den, t

    # ── ƯỚC LƯỢNG `ảnh − B` CHO PHÉP GỠ TRỘN ────────────────────────────────────────────────
    # KHÔNG ước lượng `B` rồi trừ `ảnh − B` ở khổ gốc. Làm thế là hỏng, và hỏng theo một cách đo
    # được: `B` dựng trên lưới mờ (cạnh dài 400–1024) KHÔNG mang nổi chi tiết nền nhỏ hơn ~2 px
    # lưới, nên với một hậu cảnh rậm (lá cây, gạch) phép trừ lấy đi một mức TRUNG BÌNH thay vì lấy
    # đi đúng cấu trúc — và toàn bộ cấu trúc nét đó ở lại trên biên người. Đo trên ca sọc dựng
    # riêng: phần nền cũ còn sót TĂNG từ 9.5% lên 16.5%. Chữa một lỗi bằng cách gây một lỗi khác.
    #
    # Cách đúng: chỉ gỡ phần TẦN SỐ THẤP, đúng phần mà lưới mờ mang được, và để nguyên phần cao.
    # Viết ra thì hai lần lọc triệt tiêu gần hết:
    #
    #     B̂ = B_nền + (ảnh − L)        L = lọc thông thấp THƯỜNG (không trọng số) cùng bán kính
    #     ⇒ ảnh − B̂ = L − B_nền                       ← toàn bộ vế phải sống trên LƯỚI
    #
    # `L − B_nền` là "trung bình cả xóm" trừ "trung bình chỉ những hàng xóm là nền" — tức đúng
    # lượng CHỦ THỂ lẫn trong xóm đó. Ở giữa vùng nền thuần, mọi trọng số bằng 1 nên hai cái bằng
    # nhau TỪNG BIT và số hạng này biến mất — đó là lý do preset cũ không đổi một pixel nào ngoài
    # vành quanh chủ thể.
    fill_sigma = max(0.3, BLUR_FILL_SIGMA_FRAC * sigma)
    b_num = _gauss(src * w3, fill_sigma)
    b_den = _gauss(w, fill_sigma)
    b_den3 = b_den if src.ndim == 2 else b_den[..., None]
    b_local = b_num / np.maximum(b_den3, BLUR_DEN_FLOOR)
    b_bad = b_den3 < BLUR_DEN_FLOOR
    if b_bad.any():
        b_local = np.where(b_bad, src, b_local)
    l_plain = _gauss(src, fill_sigma)

    # ── HỆ SỐ HIỆU CHUẨN `k` — CHÍNH HAI TOÁN TỬ TRÊN, ÁP LÊN TRƯỜNG ALPHA ──────────────────
    # `L − B_nền = k·(F − B)` với `k = ⟨s⟩ − ⟨s⟩_w`. `k` không phải ẩn số: chạy đúng hai phép lọc
    # vừa dùng lên chính `s = 1 − α` là ra nó. Toàn bộ lập luận và bảng số ở `BLUR_UNMIX_EPS`.
    #
    # KHÔNG BÁM VÀO MIỀN LUỸ THỪA: `k` là một tỉ lệ HÌNH HỌC của cửa sổ (chủ thể chiếm bao nhiêu
    # phần), không phải một đại lượng quang học, nên nó không đi qua `v^p` và không cần khai căn.
    s_small = 1.0 - a_small
    ls = _gauss(s_small, fill_sigma)
    bs = _gauss(s_small * w, fill_sigma) / np.maximum(b_den, BLUR_DEN_FLOOR)
    kcal = ls - bs
    # Nơi mẫu số dưới sàn thì `bs` là số vô nghĩa ⇒ không có thông tin để tách F khỏi B. Đặt hệ
    # số về 0 (phép sửa tắt) chứ không để một giá trị rác đi qua phép chia chính quy hoá.
    if b_bad.any():
        kcal = np.where(b_den < BLUR_DEN_FLOOR, 0.0, kcal)

    if p > 1.0:
        # Khai căn NGAY TRÊN LƯỚI, trước khi phóng lên: `filled` là trung bình luỹ thừa nên nó
        # sống trong miền `v^p`, và cộng/trừ nó với ảnh thật ở miền tuyến tính là trộn hai đơn vị
        # khác nhau. Cả ba đại lượng phải về cùng miền BẰNG CÙNG phép nghịch.
        inv = 1.0 / p
        filled = cv2.pow(np.maximum(filled, 0.0), inv)
        b_local = cv2.pow(np.maximum(b_local, 0.0), inv)
        l_plain = cv2.pow(np.maximum(l_plain, 0.0), inv)

    # GHÉP Ở KHỔ GỐC VỚI ALPHA SẮC NÉT — đây là chỗ biên chủ thể giữ được độ nét của ống kính
    # thật. Phóng `up` lên rồi ghép bằng alpha đã bị làm mờ theo là cách kinh điển tạo ra viền
    # đôi quanh vai.  `img + (nền_mờ − B̂)·α` giữ hai mảng trung gian thay vì bốn.
    a3 = alpha if img.ndim == 2 else alpha[..., None]
    delta = _grow(filled, img.shape[:2])
    delta -= img
    if q_small is not None:
        # Phần `q < 1/(N−1)` được trộn ở ĐÂY, ở khổ gốc, giữa `img` và lớp 1 — không trên lưới.
        # Ở q = 0 hệ số bằng 0 nên `delta` bằng 0 TUYỆT ĐỐI và vùng nền gần giữ nguyên từng bit.
        near = np.clip(np.asarray(depth, dtype=np.float32), 0.0, 1.0)
        if near.shape[:2] != img.shape[:2]:
            near = cv2.resize(near, (img.shape[1], img.shape[0]),
                              interpolation=cv2.INTER_LINEAR)
        np.clip(near * (_depth_levels() - 1.0), 0.0, 1.0, out=near)
        delta *= near if img.ndim == 2 else near[..., None]
        del near

    # ── SỐ HẠNG GỠ TRỘN, BIÊN ĐỘ TỰ HIỆU CHUẨN ─────────────────────────────────────────────
    #   (F − B) ≈ (L − B_nền)·k/(k² + ε²)        chia có chính quy hoá, trần khuếch đại 1/(2ε)
    #   delta   += s·(F − B)                     `s` của CHÍNH pixel, ở khổ gốc, sắc nét
    # Ở nền thuần `s = 0` nên số hạng tự tắt — đó là lý do bản này KHÔNG còn cửa theo alpha nữa;
    # Cửa `BLUR_UNMIX_LO/HI` đã BỎ HẲN 18/08 (nghỉ hưu từ 01/08, 0 người đọc — tra git nếu
    # cần số đo cũ). Đường đang chạy là gỡ-trộn tự hiệu chuẩn; xem `BLUR_UNMIX_EPS`.
    #
    # NHÂN HỆ SỐ NGAY TRÊN LƯỚI rồi mới phóng: mảng lưới lớn nhất là 1024² × 3 × 4 B = 12 MB, còn
    # một mảng khổ xuất là 537 MB. Phóng hai cái rồi nhân là trả 537 MB cho một phép nhân.
    eps = max(1e-3, float(_tk("bg_unmix_eps", BLUR_UNMIX_EPS)))
    gain = kcal / (kcal * kcal + eps * eps)
    fb = l_plain - b_local
    fb *= gain if src.ndim == 2 else gain[..., None]
    corr = _grow(fb, img.shape[:2])
    del fb
    # `s` ăn ĐÚNG chỗ mảng khổ ảnh mà cổng `m` cũ chiếm — một mảng một kênh, 179 MB ở 44.8 MP.
    s_full = np.subtract(1.0, alpha, dtype=np.float32)
    corr *= s_full if img.ndim == 2 else s_full[..., None]
    del s_full
    delta += corr
    del corr

    delta *= a3
    return img + delta


# --------------------------------------------------------------------------------------
# ĐỔI NỀN — nhóm thứ hai của tab, dùng mask ở đẳng cấp khác hẳn bốn thanh trên
# --------------------------------------------------------------------------------------
#
# Ba thanh làm sạch phía trên chỉ cần biết ĐẠI KHÁI đâu là nền. Đổi nền — và từ bản này, cả xoá
# phông — thì BIÊN LÀ TẤT CẢ, và ba thứ dưới đây là thứ phân biệt một bản ghép nhìn được với một
# bản ghép nhìn ra ngay:
#
#   1. co/nở biên     mask nào cũng để sót một viền mỏng của nền cũ. Co vào một chút là xong;
#                     không có nút này thì người dùng chỉ còn cách chấp nhận cái viền.
#   2. khử ám màu     phông xanh làm tóc ám xanh Ở TRONG vùng chủ thể — không phải ở biên. Ghép
#                     lên nền trắng là thấy một quầng xanh chạy quanh đầu. Đây là bước DUY NHẤT
#                     sửa được, vì nó giải ngược phương trình trộn chứ không phải bôi thêm màu.
#   3. làm mềm biên   nền mới thường khác hẳn nền cũ về độ nét. Biên nét căng trên một hậu cảnh
#                     mờ là dấu hiệu cắt dán rõ nhất sau cái viền.

#: Bán kính co/nở tối đa, tính theo TỈ LỆ CẠNH DÀI ảnh. Theo tỉ lệ chứ không theo pixel vì cùng
#: lý do đã dựng nên mọi tham số khác của engine: người dùng duyệt ở 1600px rồi xuất ở 5464px, và
#: "co 3 pixel" là hai hiệu ứng khác hẳn nhau ở hai khổ đó.
EDGE_SHIFT_LONG = 0.004

#: Sigma làm mềm biên tối đa, cũng theo tỉ lệ cạnh dài.
EDGE_FEATHER_LONG = 0.006

#: Sàn alpha khi giải ngược phương trình trộn. Dưới mức này pixel gần như thuần nền, và phép chia
#: cho alpha sẽ khuếch đại nhiễu thành những chấm màu chói ở rìa tóc.
SPILL_ALPHA_FLOOR = 0.15

#: Bán kính ước lượng màu nền cục bộ, theo tỉ lệ cạnh dài. Phải LỚN — nó phải với được từ trong
#: lòng chủ thể ra tới vùng nền thật, nếu không màu nền ước lượng ở giữa mái tóc là chính màu tóc
#: và phép khử ám màu thành phép trừ chính nó.
SPILL_REACH_LONG = 0.05

#: Mốc của thanh `gradient_scale`. Ở 100, hai đầu dốc rơi ĐÚNG vào hai điểm xa nhau nhất của khung
#: theo trục dốc — với dốc dọc là mép trên và mép dưới, với dốc chéo là hai góc đối. Dưới 100 dốc
#: gắt hơn và hai đầu BÃO HOÀ thành hai mảng phẳng; trên 100 dốc thoải hơn và không bao giờ chạm
#: tới `gradient_from`/`gradient_to`.
#:
#: VÌ SAO PHẢI CÓ MỘT MỐC HÌNH HỌC chứ không phải "sigma = 0.3 cạnh dài" hay một con số tương tự:
#: đây là thanh duy nhất trong file mà người dùng nhìn thấy KẾT QUẢ TOÀN CỤC của nó cùng lúc. Nếu
#: 100 không có nghĩa gì cụ thể thì cùng một preset đặt lên ảnh dọc và ảnh ngang cho hai tấm phông
#: khác hẳn nhau, và preset là thứ người ta chép qua lại giữa các buổi chụp.
GRADIENT_SCALE_REF = 100.0

#: Kẹp của `gradient_scale` — đúng dải 10..200 mà hợp đồng tham số đã khoá. Kẹp ở đây chứ không
#: tin đầu vào: preset đi từ máy này sang máy khác, và `scale = 0` là một phép chia cho 0.
GRADIENT_SCALE_MIN, GRADIENT_SCALE_MAX = 10.0, 200.0

#: Trần SỐ BẢN của bộ nhớ đệm tấm nền, giữ nguyên con số cũ.
_PLATE_CACHE_MAX = 6

#: Trần DUNG LƯỢNG của bộ nhớ đệm, và nó cần thiết chứ không phải phòng xa. Đo: một tấm nền ở khổ
#: xuất 5464×3643 (19.9 MP) là 239 MB, và ở khổ 44.8 MP mà các ghi chú khác trong file lấy làm mốc
#: thì là 537 MB. Sáu tấm khổ xuất là 1.4–3.2 GB, tức đúng vùng mà `_clean_and_unify` đã đo được
#: là máy bắt đầu swap (ghi chú RSS 3.97 GB ở đó). Trần ĐẾM BẢN một mình không chặn nổi vì nó
#: không biết mỗi bản nặng bao nhiêu — nó ra đời khi bộ đệm chỉ phục vụ ảnh nền do người dùng chọn
#: tay, tức vài ba bản một buổi; chuyển sắc thì có bảy trường để kéo và mỗi lần nhích là một khoá
#: mới, nên số bản lên rất nhanh.
#:
#: 512 MB đủ chỗ cho hai tấm khổ xuất 19.9 MP, một tấm khổ 44.8 MP, và TRỌN `_PLATE_CACHE_MAX` bản
#: ở khổ preview (đo: 20 MB một tấm ở 1600×1067). Tức đúng đường mà người dùng kéo thanh trượt thì
#: bộ đệm còn nguyên, còn đường xuất — vốn chạy một lần — thì giữ đúng cái đang cần.
_PLATE_CACHE_MAX_BYTES = 512 * 1024 * 1024

#: Khoá là một tuple ĐỘ DÀI TỰ DO, phần tử đầu LUÔN là `mode`. Kiểu cũ khoá cứng hình dạng của
#: riêng nhánh ảnh nền và không tả nổi nhánh chuyển sắc (7 trường + khổ).
_PLATE_CACHE: dict[tuple, np.ndarray] = {}


def _cache_plate(key: tuple, plate: np.ndarray) -> np.ndarray:
    """Ghi tấm nền vào bộ đệm, dọn chỗ trước khi ghi. Trả về CHÍNH `plate` để gọi dạng `return`."""
    if (len(_PLATE_CACHE) >= _PLATE_CACHE_MAX
            or sum(v.nbytes for v in _PLATE_CACHE.values()) + plate.nbytes
            > _PLATE_CACHE_MAX_BYTES):
        _PLATE_CACHE.clear()
    _PLATE_CACHE[key] = plate
    return plate


def _px(shape: tuple, frac: float, ipd: float | None = None) -> float:
    """Tỉ lệ cạnh dài → pixel. Có `ipd` thì lấy min với thang IPD, đúng quy ước của `matting`."""
    long_edge = float(max(shape[0], shape[1]))
    r = long_edge * float(frac)
    if ipd and ipd > 0:
        r = min(r, float(ipd) * frac * 12.0)
    return max(0.0, r)


def shape_alpha(a: np.ndarray, p: BackgroundParams, *, ipd: float | None = None) -> np.ndarray:
    """
    Co/nở rồi làm mềm alpha CHỦ THỂ. Trả mảng mới; không sửa mảng của người gọi.

    Co/nở làm bằng phép co giãn hình thái trên ảnh XÁM, không phải bằng cách dời ngưỡng. Dời
    ngưỡng (`a > 0.5 ± t`) cũng dịch được biên, nhưng nó dịch KHÁC NHAU ở chỗ biên dốc và chỗ
    biên thoải — mà biên quanh sợi tóc thì thoải còn quanh vai thì dốc. Kết quả là vai co vào 1
    pixel trong khi tóc co vào 5, và mái tóc bị gặm mất. Phép co giãn hình thái dịch đều mọi chỗ
    đúng bằng bán kính cấu trúc.
    """
    out = np.asarray(a, dtype=np.float32)
    # `_num` chứ không `np.clip` trần: một `edge_shift: NaN` trong preset đi tới `int(round(NaN))`
    # là ValueError, bị `except` của `apply()` nuốt, và CẢ TAB Phông nền tắt câm — đổi nền biến
    # mất không một dòng log. Đo được: maxΔ = 0.0 với preset đang bật mode=color.
    shift = _num(getattr(p, "edge_shift", 0.0), 0.0, -100.0, 100.0) / 100.0
    if shift != 0.0:
        r = int(round(_px(out.shape, EDGE_SHIFT_LONG, ipd) * abs(shift)))
        if r >= 1:
            k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
            out = cv2.erode(out, k) if shift < 0 else cv2.dilate(out, k)

    feather = _num(getattr(p, "edge_feather", 0.0), 0.0, 0.0, 100.0) / 100.0
    if feather > 0.0:
        sigma = _px(out.shape, EDGE_FEATHER_LONG, ipd) * feather
        if sigma > 0.3:
            out = cv2.GaussianBlur(out, (0, 0), sigma, borderType=cv2.BORDER_REPLICATE)
    return np.clip(out, 0.0, 1.0)


def _local_background(bgr: np.ndarray, a: np.ndarray, reach: float) -> np.ndarray:
    """
    Màu nền ước lượng TẠI MỌI PIXEL, kể cả những pixel nằm sâu trong chủ thể.

    Làm bằng tích chập chuẩn hoá: làm mờ `ảnh × trọng số nền` rồi CHIA cho ảnh mờ của chính
    trọng số đó. Phép chia là mấu chốt — nó khiến kết quả là trung bình có trọng số của các pixel
    NỀN ở gần, chứ không phải trung bình của cả vùng (vốn sẽ bị chính màu tóc kéo lệch).

    Hạ mẫu xuống lưới 256 trước khi làm mờ: bán kính cần rất lớn (5% cạnh dài) và một Gaussian
    bán kính đó ở khổ xuất là hàng trăm ms cho một đại lượng vốn rất trơn.
    """
    h, w = a.shape[:2]
    n = 256
    sh = (max(2, int(round(n * h / max(h, w)))), max(2, int(round(n * w / max(h, w)))))
    small = cv2.resize(bgr, (sh[1], sh[0]), interpolation=cv2.INTER_AREA)
    # ── TRỌNG SỐ LUỸ THỪA 4, KHÔNG PHẢI `1 − α` TRỰC TIẾP ─────────────────────────────────
    # Lấy thẳng `1 − α` làm trọng số thì một pixel nửa nền nửa chủ thể vẫn góp gần nửa tiếng nói,
    # mà GIÁ TRỊ của nó là một hỗn hợp chứ không phải màu nền. Ước lượng vì thế bị kéo về phía
    # tiền cảnh, và phép giải ngược trừ đi thiếu.
    #
    # Ca đối chứng đo được: với trọng số `1 − α`, phép khử chỉ gỡ 36% sai lệch. Luỹ thừa 4 dìm
    # pixel nửa vời xuống còn 1/16 tiếng nói và chỉ nghe những pixel gần như thuần nền.
    wbg = cv2.resize(1.0 - a, (sh[1], sh[0]), interpolation=cv2.INTER_AREA)
    wbg = wbg * wbg
    wbg = wbg * wbg
    sigma = max(1.0, reach * max(sh))
    num = cv2.GaussianBlur(small * wbg[..., None], (0, 0), sigma,
                           borderType=cv2.BORDER_REPLICATE)
    # `wbg` phải là MẢNG 2 CHIỀU ở đây, và `[..., None]` phải đặt SAU phép làm mờ.
    # `cv2.GaussianBlur` nuốt chiều cuối khi nó bằng 1: đưa vào (256,171,1) thì nhận về
    # (256,171), và phép chia ngay dưới ném `ValueError`. Ngoại lệ đó bị `except` bao quanh
    # `apply()` nuốt gọn, nên triệu chứng duy nhất là thanh `spill` không có tác dụng — không
    # log, không lỗi, không gì cả. Chỉ phép đo BIÊN ĐỘ mới bắt được.
    den = cv2.GaussianBlur(wbg, (0, 0), sigma, borderType=cv2.BORDER_REPLICATE)[..., None]
    est = num / np.maximum(den, 1e-3)
    return cv2.resize(est, (w, h), interpolation=cv2.INTER_LINEAR)


def suppress_spill(bgr: np.ndarray, a: np.ndarray, amount: float) -> np.ndarray:
    """
    Gỡ màu nền cũ ra khỏi chủ thể bằng cách GIẢI NGƯỢC phương trình trộn.

    Mọi pixel ở rìa là một phép trộn:  `C = α·F + (1−α)·B`. Biết `C`, biết `α`, ước lượng được
    `B`, thì `F` giải ra được thẳng:  `F = (C − (1−α)·B) / α`.

    Đây là điểm khác biệt với mọi cách "khử ám màu" bằng cách hạ độ rực hay xoay sắc: những cách
    đó BÔI THÊM một phép chỉnh lên trên vấn đề, còn phép này lấy ra đúng thứ đã bị cộng vào. Trên
    một sợi tóc có α = 0.3 trước phông xanh, 70% màu pixel đó LÀ phông — hạ độ rực chỉ làm nó
    thành xám xanh, còn giải ngược cho ra đúng màu tóc.

    Sàn `SPILL_ALPHA_FLOOR` không thể bỏ: khi α → 0 phép chia nổ tung và biến rìa tóc thành những
    chấm màu chói.
    """
    k = float(np.clip(amount, 0.0, 100.0)) / 100.0
    if k <= 0.0:
        return bgr
    est = _local_background(bgr, a, SPILL_REACH_LONG)
    av = np.maximum(a, SPILL_ALPHA_FLOOR)[..., None]
    fg = (bgr - (1.0 - av) * est) / av
    fg = np.clip(fg, 0.0, 1.0)
    # ── GIẢM CHẤN CHỈ Ở ĐẦU DƯỚI, KHÔNG PHẢI CẢ HAI ĐẦU ────────────────────────────────────
    # Bản đầu dùng `4α(1−α)`, một mái vòm đạt 1.0 tại α = 0.5 rồi tụt về 0 ở cả hai đầu. Ca đối
    # chứng bắt được ngay: dựng ảnh trộn từ tiền cảnh và phông đã biết, phép khử chỉ gỡ được 33%
    # sai lệch thay vì gần hết — vì ở α = 0.85, nơi vẫn còn 15% phông bám vào, mái vòm chỉ cho
    # áp 51% phép sửa.
    #
    # Đầu TRÊN không cần giảm chấn: tại α = 1 công thức `(C − 0·B)/1` đã tự cho `F = C`. Lõi chủ
    # thể được chính phép toán bảo vệ, không phải nhờ một hệ số nhân.
    # Đầu DƯỚI thì cần thật: khi α → 0 phép chia nổ tung và biến rìa tóc thành chấm màu chói.
    u = np.clip(np.clip(a, 0.0, 1.0) / (2.0 * SPILL_ALPHA_FLOOR), 0.0, 1.0)
    w = (u * u * (3.0 - 2.0 * u))[..., None]
    return bgr + (fg - bgr) * (k * w)


# --------------------------------------------------------------------------------------
# NỀN CHUYỂN SẮC — dốc màu dựng bằng máy, và toàn bộ cái khó nằm ở tám bit
# --------------------------------------------------------------------------------------
#
# VÌ SAO KHÔNG PHẢI MỘT MÀU PHẲNG LÀ ĐỦ
# Phông studio thật gần như không bao giờ phẳng: một softbox đặt lệch luôn để lại một dốc sáng
# trên giấy, và một hắt sáng nền để lại một quầng tròn. Ghép một chủ thể chụp bằng đèn studio lên
# một mảng màu phẳng TUYỆT ĐỐI là thứ mắt bắt được ngay dù không nói được vì sao: chủ thể có bóng
# đổ và có hướng sáng, còn cái nền sau lưng thì tuyệt nhiên không có manh mối nào.
#
# HAI THỨ PHẢI QUYẾT, VÀ CẢ HAI ĐỀU LÀ CHUYỆN HÌNH HỌC
#
# 1. TOẠ ĐỘ ĐẲNG HƯỚNG, KHÔNG PHẢI [-1,1] MỖI TRỤC.
#    Cách hiển nhiên (và là cách `_basis` dùng, đúng cho việc của nó) là chuẩn hoá mỗi trục về
#    [-1,1] độc lập. Với một mặt đa thức khớp bình phương tối thiểu thì không sao — hệ số tự bù.
#    Với một GÓC thì hỏng: trên khung 3:2, một trục "45°" trong toạ độ đã bóp méo hiện lên màn
#    hình thành 33.7°. Người dùng gõ 45 và thấy một góc khác, và họ không có cách nào biết vì sao.
#    Nên ở đây một đơn vị theo x và một đơn vị theo y là CÙNG một số pixel; cạnh DÀI trải đúng
#    [-1, 1], cạnh ngắn trải hẹp hơn theo đúng tỉ lệ khung.
#
# 2. CHIA CHO BỀ RỘNG HÌNH CHIẾU CỦA KHUNG LÊN TRỤC DỐC, KHÔNG PHẢI CHO CẠNH DÀI.
#    Đã thử chia cho cạnh dài: ở 0° và 90° không phân biệt được, nhưng ở 45° trên khung vuông thì
#    hình chiếu của khung lên trục dốc dài gấp √2, nên hai góc đối chỉ đi được 71% quãng đường —
#    `scale = 100` không còn nghĩa "trải đúng toàn khung" nữa mà thành "trải đúng toàn khung, trừ
#    khi bạn xoay nó". Chia cho `|cosθ|·nửa_rộng + |sinθ|·nửa_cao` cho đúng nghĩa ở MỌI góc.
#
# DỰNG Ở KHỔ THẬT — MỘT LỰA CHỌN CÓ THẬT, KHÔNG PHẢI MẶC ĐỊNH VÌ CHƯA NGHĨ TỚI
# Bốn thanh làm sạch đều tính phần đắt ở một lưới cố định rồi `_grow` lên, và lập luận luôn đúng:
# một trường ĐÃ lọc thông thấp không chứa chi tiết nhỏ hơn bán kính của nó. `t` còn trơn hơn thế —
# nó là hàm bậc nhất của toạ độ — nên về nguyên tắc nó là ứng viên hoàn hảo cho đúng mẹo đó.
#
# ĐÃ THỬ VÀ ĐÃ BỎ. Đo ở khổ xuất 19.9 MP (5464×3643):
#
#     `_gradient_t` dựng thẳng khổ thật         34 ms
#     dựng ở lưới 256 rồi `cv2.resize` lên       1 ms      ← rẻ hơn 34 lần
#
# nhưng hai đường KHÔNG cho cùng một tấm nền: lệch 2.3e-3, tức 0.59 LSB. Lệch không đến từ phép
# nội suy (nội suy song tuyến một hàm bậc nhất là chính xác) mà từ QUY ƯỚC TÂM PIXEL: `cv2.resize`
# và phép chuẩn hoá ở `_gradient_t` đặt gốc toạ độ lệch nhau nửa pixel ở mỗi thang, cộng dồn qua
# tỉ lệ 21× thành một cú dịch dốc cỡ 10 pixel. Sửa được — viết lại phép chuẩn hoá cho khớp quy ước
# của OpenCV. Đổi lại: thêm một hằng số lưới và thêm một quy ước nữa để sai, để tiết kiệm 33 ms
# trong một lần dựng 344 ms vốn chỉ chạy MỘT LẦN cho mỗi khổ rồi vào cache. Không đáng.
#
# DITHER Ở KHỔ THẬT — VÀ PHẢI NÓI RÕ PHÉP ĐO KHÔNG CHỨNG MINH ĐƯỢC ĐIỀU GÌ
# Lý lẽ trên giấy thì gọn: dither là nhiễu TRẮNG, toàn bộ năng lượng ở tần số cao, đúng dải mà
# `INTER_LINEAR` cắt đi. Và đo được thật — trên dốc 0.50 → 0.42 khổ 1024, độ lệch chuẩn tụt từ
# 0.409 LSB (dựng thẳng) xuống 0.267 LSB (dựng ở lưới 256 rồi phóng), tức còn 65% và đã dưới hẳn
# liều TPDF chuẩn ±1 LSB.
#
# NHƯNG PHÉP ĐO NGHIỆM THU KHÔNG PHÂN XỬ ĐƯỢC HAI CÁCH ẤY: số bậc phân biệt được ở 1/8 LSB là 162
# (lưới 256) so với 164 (khổ thật) — chênh 1%, trong khi bản KHÔNG dither chỉ được 22. Nên "phóng
# dither lên thì banding quay lại" là mệnh đề chưa có bằng chứng ở đây; thứ đo được chỉ là biên độ
# tụt 35%. Dither dựng ở khổ thật vì nó đi kèm miễn phí với `t` ở khổ thật, KHÔNG phải vì có phép
# đo nào bắt nó phải thế. Ngày nào tấm nền phải dựng ở lưới nhỏ vì lý do khác, đây là chỗ ghi lại
# rằng chỉ cần đo lại đúng cột "số bậc" là biết ngay có mất gì không.
#
# DITHER DÙNG LẠI `_dither`/`QUANT_STEP` CỦA `_deband`, KHÔNG VIẾT BẢN THỨ HAI
# Cùng một bài toán (phá lưới lượng tử của ĐẦU RA), cùng một liều chuẩn (TPDF ±1 LSB, khử cả
# moment 1 lẫn moment 2 của sai số lượng tử), và quan trọng nhất: cùng một ô nhiễu TẤT ĐỊNH. Nếu
# hai nơi dùng hai bộ sinh khác nhau thì ở ảnh vừa đổi nền chuyển sắc vừa bật `debanding`, hai
# lớp hạt độc lập cộng lại thành √2 lần biên độ — thấy được, và không ai lần ra vì sao.


def _num(v, default: float, lo: float, hi: float) -> float:
    """Số đã làm sạch và kẹp. Preset đi từ máy khác có thể mang `None`, chuỗi, NaN hay `inf`."""
    try:
        x = float(v)
    except (TypeError, ValueError):
        return default
    if not math.isfinite(x):
        return default
    return float(min(max(x, lo), hi))


def _colour3(raw, default: tuple) -> tuple:
    """BGR 0..1 đã làm sạch, LUÔN đủ ba số và LUÔN hashable — nó còn phải làm khoá cache."""
    try:
        c = [float(x) for x in list(raw or ())[:3]]
    except (TypeError, ValueError):
        c = []
    out = []
    for i in range(3):
        v = c[i] if i < len(c) else default[i]
        if not math.isfinite(v):
            v = default[i]
        out.append(float(min(max(v, 0.0), 1.0)))
    return tuple(out)


def _gradient_spec(p: BackgroundParams) -> tuple:
    """
    Bảy trường chuyển sắc, đã làm sạch, gói thành một tuple bất biến.

    ĐÂY VỪA LÀ ĐẦU VÀO DỰNG VỪA LÀ KHOÁ CACHE, và đó là cả lý do nó tồn tại. Bản đầu tính khoá ở
    `_plate` và đọc `p` lần nữa ở hàm dựng: hai chỗ đọc cùng một `p` là hai chỗ có thể lệch nhau,
    và cách nó hỏng thì im lặng hoàn toàn — thêm một trường vào hàm dựng mà quên thêm vào khoá thì
    tấm nền CŨ được trả lại, người dùng kéo thanh trượt và không thấy gì nhúc nhích. Gộp làm một
    thì "trường ảnh hưởng ảnh nhưng không ảnh hưởng khoá" trở thành điều không viết ra được.

    `gradient_angle` vẫn nằm trong khoá kể cả khi `kind == "radial"` (nơi nó không có tác dụng),
    và `gradient_center` vẫn nằm trong khoá khi `kind == "linear"`. Chuẩn hoá chúng về 0 sẽ tiết
    kiệm được vài lần dựng lại vô ích, nhưng đổi lại là hai nhánh đặc biệt trong đúng cái hàm mà
    tính đúng đắn của cả bộ đệm dựa vào. Giá của việc không tối ưu: một lần dựng thừa khi người
    dùng kéo một thanh mà panel lẽ ra nên ẩn.
    """
    kind = str(getattr(p, "gradient_kind", "linear") or "linear").lower()
    if kind != "radial":
        kind = "linear"
    ctr = list(getattr(p, "gradient_center", None) or ())[:2]
    return (
        kind,
        _colour3(getattr(p, "gradient_from", None), (1.0, 1.0, 1.0)),
        _colour3(getattr(p, "gradient_to", None), (0.45, 0.45, 0.45)),
        _num(getattr(p, "gradient_angle", 90.0), 90.0, -3600.0, 3600.0),
        _num(ctr[0] if len(ctr) > 0 else 0.5, 0.5, -4.0, 5.0),
        _num(ctr[1] if len(ctr) > 1 else 0.5, 0.5, -4.0, 5.0),
        _num(getattr(p, "gradient_scale", GRADIENT_SCALE_REF), GRADIENT_SCALE_REF,
             GRADIENT_SCALE_MIN, GRADIENT_SCALE_MAX),
    )


def _gradient_t(spec: tuple, h: int, w: int) -> np.ndarray:
    """
    Tham số dốc `t` ∈ [0,1] tại mọi pixel: 0 = `gradient_from`, 1 = `gradient_to`.

    LINEAR. `t = 0.5 + 0.5·spread·(u·cosθ + v·sinθ)/D`, kẹp về [0,1]. `u`, `v` là toạ độ ĐẲNG
    HƯỚNG (cạnh dài trải [-1,1]), `D = |cosθ|·nửa_rộng + |sinθ|·nửa_cao` là nửa bề rộng hình chiếu
    của khung lên trục dốc, và `spread = 100/scale`. Ở `scale = 100` thì `spread = 1` và hai điểm
    xa nhau nhất của khung theo trục dốc rơi đúng vào `t = 0` và `t = 1`.

    Quy ước góc: θ tính bằng ĐỘ, và y tăng XUỐNG DƯỚI theo toạ độ ảnh, nên θ = 90 cho `sinθ = 1`,
    tức `t` tăng dần từ trên xuống — `gradient_from` ở mép trên. Đo trên khung 200×256, dốc trắng
    → đen: hồ sơ theo hàng đi từ 0.9994 xuống 0.0007, đơn điệu tuyệt đối (bước dương lớn nhất là
    −4.4e-3, tức không có bước dương nào), còn hồ sơ theo cột chỉ dao động 6.95e-4 = 0.18 LSB —
    đúng bằng mức nhiễu dither còn sót sau khi trung bình 200 hàng. Ở θ = 0 hai con số ấy đổi chỗ
    cho nhau (5.2e-4 theo hàng, 0.9986 theo cột): đổi TRỤC, không phải đổi giá trị.

    Kiểm lại mệnh đề "scale 100 trải đúng toàn khung" ở nhiều góc trên khung vuông 400×400, đo
    min/max của tấm nền: 0.0000/1.0000 ở 0°, 30°, 90°; 0.0000/0.9998 ở 45°; 0.0002/1.0000 ở 135°.
    Phần lẻ 2e-4 là dither ở đúng pixel góc, không phải sai số hình học.

    RADIAL. `t = r/R` với `r` là khoảng cách đẳng hướng tới `gradient_center` và `R = scale/100`
    lần NỬA CẠNH DÀI. Bán kính KHÔNG tính theo khoảng cách từ tâm tới góc xa nhất, dù cách đó nghe
    "phủ khung" hơn: nó buộc bán kính phụ thuộc vị trí tâm, nên kéo tâm sang một bên sẽ đồng thời
    làm dốc thoải ra — một sự dính líu giữa hai thanh trượt mà người dùng không xin và không gỡ
    được. Nửa cạnh dài độc lập với tâm, nên hai thanh ở đây thật sự vuông góc nhau.

    Toạ độ dựng bằng CỘNG BROADCAST hai vectơ một chiều, không bằng `np.mgrid`: ở khổ xuất 44.8 MP
    `mgrid` cấp phát hai mảng 179 MB chỉ để chứa hai dãy `arange` lặp lại. Bản này cấp phát đúng
    MỘT mảng (h, w) — chính `t`.
    """
    kind, _c0, _c1, angle, cx, cy, scale = spec
    spread = GRADIENT_SCALE_REF / scale

    # Nửa cạnh dài, tính bằng pixel. `max(1.0, …)` để ảnh 1×1 không chia cho 0.
    half = max(1.0, (max(h, w) - 1) * 0.5)
    xs = (np.arange(w, dtype=np.float32) - (w - 1) * 0.5) / half
    ys = (np.arange(h, dtype=np.float32) - (h - 1) * 0.5) / half
    ax, ay = (w - 1) / (2.0 * half), (h - 1) / (2.0 * half)      # nửa rộng, nửa cao

    if kind == "radial":
        dx = xs - np.float32((cx - 0.5) * 2.0 * ax)
        dy = ys - np.float32((cy - 0.5) * 2.0 * ay)
        t = np.add(np.square(dy)[:, None], np.square(dx)[None, :])
        np.sqrt(t, out=t)
        t *= np.float32(spread)              # R = 1/spread nửa-cạnh-dài ⇒ chia cho R là nhân spread
        return np.clip(t, 0.0, 1.0, out=t)

    th = math.radians(angle)
    ca, sa = math.cos(th), math.sin(th)
    d = abs(ca) * ax + abs(sa) * ay
    if d < 1e-6:                             # ảnh 1×1, hoặc khung suy biến — dốc thành hằng số
        d = 1.0
    k = 0.5 * spread / d
    # Gộp hằng số vào hai vectơ TRƯỚC khi broadcast: một phép cộng (h, w) thay vì hai phép nhân
    # cộng một phép cộng ở khổ đầy đủ.
    row = xs * np.float32(k * ca)
    col = ys * np.float32(k * sa) + np.float32(0.5)
    t = np.add(col[:, None], row[None, :])
    return np.clip(t, 0.0, 1.0, out=t)


def _gradient_plate(spec: tuple, h: int, w: int) -> np.ndarray:
    """
    Tấm nền chuyển sắc float32 BGR 0..1 ở khổ (h, w), ĐÃ rải dither.

    Ba kênh dùng CHUNG một ô nhiễu, cố ý. Ba ô độc lập cho ra nhiễu MÀU (mỗi pixel lệch sắc một
    chút), còn một ô dùng chung cho ra nhiễu ĐỘ SÁNG thuần — cùng một biên độ nhưng mắt người nhạy
    với nhiễu màu ở vùng phẳng hơn hẳn nhiễu sáng, và một tấm phông chuyển sắc thì toàn là vùng
    phẳng. Về mặt chống banding thì không mất gì: các vòng đồng mức của ba kênh nằm ở ba chỗ khác
    nhau (vì `from`→`to` khác nhau theo kênh), nên mỗi kênh vẫn nhận đủ ±1 LSB TPDF của riêng nó.

    THỨ TỰ CẤP PHÁT LÀ CÓ CHỦ Ý, và cái giá của nó đã ĐO chứ không đoán. Ở khổ xuất 19.9 MP
    (5464×3643) `out` là 239 MB, mỗi mặt phẳng một kênh là 80 MB:

        ghi thẳng vào lát `out[..., i]`     86 ms     đỉnh = out + t              = 319 MB
        `np.stack` ba mặt phẳng dựng sẵn    73 ms     đỉnh = out + t + 3 mặt phẳng = 558 MB

    Ghi vào lát là ghi có BƯỚC NHẢY nên chậm hơn 18%, và đổi lại 239 MB không bao giờ đi qua bộ
    nhớ. Đây là đường chạy MỘT LẦN cho mỗi khổ rồi vào cache, còn 239 MB thì nằm thẳng trên đường
    tới chỗ máy bắt đầu swap — xem ghi chú RSS 3.97 GB ở `_clean_and_unify`. (Bản trước đoán là
    "chậm ~2 lần"; đo ra 18%, nên lựa chọn này còn dễ hơn nhiều so với lúc viết.)

    `t` được thả TRƯỚC khi gọi `_dither`, và dither cộng qua view `[..., None]` chứ không nhân bản
    ra ba kênh — nếu không thì đỉnh lại thêm 239 MB nữa, đúng khoản vừa tiết kiệm được.

    DITHER RẢI CẢ KHI DỐC SUY BIẾN (`from == to`), và đó là quyết định chứ không phải bỏ sót. Ca
    ấy cho ra một mảng màu phẳng có hạt ±1 LSB thay vì phẳng tuyệt đối như `mode = "color"`. Giữ
    nguyên vì hai lý do: hạt ±1 LSB nằm dưới ngưỡng phân giải của mọi thiết bị hiển thị, và vì
    chính lập luận đã dựng nên `CREASE_SIGMA_LONG` ở đầu file — bỏ sạch hạt là ra mảng nhựa, mà
    mảng nhựa 8-bit thì banding quay lại ngay khi có ai đó chỉnh màu nó ở bước sau. Thêm một nhánh
    `if from == to` là thêm một đường chạy nữa để sai, đổi lấy một khác biệt không nhìn thấy được.
    """
    _kind, c0, c1, *_rest = spec
    t = _gradient_t(spec, h, w)
    out = np.empty((h, w, 3), dtype=np.float32)
    for i in range(3):
        np.multiply(t, np.float32(c1[i] - c0[i]), out=out[..., i])
        out[..., i] += np.float32(c0[i])
    del t
    out += _dither((h, w), DITHER_STEPS * QUANT_STEP)[..., None]
    return np.clip(out, 0.0, 1.0, out=out)


def _plate(p: BackgroundParams, shape: tuple) -> np.ndarray | None:
    """
    Tấm nền mới ở khổ (H, W), float32 BGR 0..1. `None` nghĩa là không đổi nền.

    Ảnh nền được cache theo (đường dẫn, mtime, khổ, kiểu khớp) — người dùng kéo thanh `spill` thì
    không có lý do gì đọc lại và co giãn lại một file JPG 20 MP ở mỗi khung.
    """
    h, w = int(shape[0]), int(shape[1])
    mode = str(getattr(p, "mode", "keep") or "keep").lower()

    if mode == "color":
        c = list(getattr(p, "color", None) or [1.0, 1.0, 1.0])[:3]
        while len(c) < 3:
            c.append(1.0)
        return np.full((h, w, 3), np.clip(np.asarray(c, dtype=np.float32), 0.0, 1.0),
                       dtype=np.float32)

    if mode == "gradient":
        # Khoá = `mode` + TRỌN spec + khổ. `spec` là chính đầu vào của hàm dựng, nên không có
        # trường nào đổi được tấm nền mà không đổi khoá — xem `_gradient_spec`.
        spec = _gradient_spec(p)
        key = ("gradient", spec, h, w)
        hit = _PLATE_CACHE.get(key)
        if hit is not None:
            return hit
        try:
            return _cache_plate(key, _gradient_plate(spec, h, w))
        except Exception:
            # Cùng luật với nhánh ảnh nền: hỏng thì KHÔNG đổi nền, không ném ra ngoài.
            return None

    if mode != "image":
        return None
    path = str(getattr(p, "image_path", "") or "")
    if not path:
        return None
    fit = str(getattr(p, "fit", "cover") or "cover").lower()
    try:
        mt = Path(path).stat().st_mtime
    except OSError:
        return None
    key = ("image", path, mt, h, w, fit,
           round(float(getattr(p, "image_zoom", 100.0)), 2),
           tuple(round(float(v), 3)
                 for v in (list(getattr(p, "image_offset", None) or [0.0, 0.0])[:2])))
    hit = _PLATE_CACHE.get(key)
    if hit is not None:
        return hit
    try:
        # `core.imread` chứ KHÔNG phải `cv2.imread` — đây từng là chỗ đọc ảnh DUY NHẤT trong
        # engine đi cửa sau: tấm nền thay phông chọn từ thư mục có dấu tiếng Việt sẽ không mở
        # được trên Windows, và tấm nền Adobe RGB / Display-P3 bị dán vào ảnh với màu sai vì
        # ICC bị vứt. Qua cửa chung thì cả hai lỗi biến mất cùng lúc.
        raw = core.imread(path, cv2.IMREAD_COLOR)
        if raw is None or raw.size == 0:
            return None
        img = raw.astype(np.float32) / 255.0
        ih, iw = img.shape[:2]
        zoom = float(np.clip(float(getattr(p, "image_zoom", 100.0)), 50.0, 300.0)) / 100.0
        offs = list(getattr(p, "image_offset", None) or [0.0, 0.0])[:2] + [0.0, 0.0]
        offx = float(np.clip(offs[0], -100.0, 100.0)) / 100.0
        offy = float(np.clip(offs[1], -100.0, 100.0)) / 100.0
        if fit == "stretch":
            out = cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA)
        else:
            # `cover` phóng theo cạnh THIẾU rồi cắt giữa; `contain` theo cạnh THỪA rồi chèn nền.
            # `zoom` nhân TRÊN NỀN của hệ số fit, `offset` dịch cửa sổ nhìn — trước bản này tấm
            # nền luôn neo cứng ở tâm, và người dùng không có cách nào đưa đường chân trời của
            # nó xuống dưới vai chủ thể ngoài việc mở app khác sửa file rồi tải lại.
            s = (max(w / iw, h / ih) if fit != "contain" else min(w / iw, h / ih)) * zoom
            nw, nh = max(1, int(round(iw * s))), max(1, int(round(ih * s)))
            r = cv2.resize(img, (nw, nh),
                           interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
            # Vị trí dán = tâm + offset (% nửa khung). Ở `cover` kẹp lại để tấm nền không rời
            # hẳn mép — một khe hở đen ở cạnh khung là lỗi thấy ngay; ở `contain` thì để trôi
            # tự do, vì hai dải trống vốn đã là hành vi của contain, thêm một dải không phải
            # lỗi mới.
            px = (w - nw) * 0.5 + offx * w * 0.5
            py = (h - nh) * 0.5 + offy * h * 0.5
            if fit != "contain" and nw >= w:
                px = float(np.clip(px, w - nw, 0.0))
            if fit != "contain" and nh >= h:
                py = float(np.clip(py, h - nh, 0.0))
            out = np.zeros((h, w, 3), dtype=np.float32)
            sx0 = max(0, int(round(-px)))
            sy0 = max(0, int(round(-py)))
            dx0 = max(0, int(round(px)))
            dy0 = max(0, int(round(py)))
            cw = min(nw - sx0, w - dx0)
            ch = min(nh - sy0, h - dy0)
            if cw > 0 and ch > 0:
                out[dy0:dy0 + ch, dx0:dx0 + cw] = r[sy0:sy0 + ch, sx0:sx0 + cw]
        out = np.ascontiguousarray(np.clip(out, 0.0, 1.0), dtype=np.float32)
    except Exception:
        return None
    return _cache_plate(key, out)


#: Bán kính tràn sáng, theo tỉ lệ cạnh dài, ở `light_wrap = 100`.
#:
#: Phải LỚN hơn hẳn bán kính làm mềm biên: đây không phải một phép làm mượt mép mà là ánh sáng
#: hắt vào, và ngoài đời nó ăn sâu vào trong hàng chục pixel chứ không phải một hai pixel. Đặt
#: nhỏ thì nó thành một viền sáng — đúng thứ nó sinh ra để tránh.
WRAP_RADIUS_LONG = 0.012


def light_wrap(comp: np.ndarray, plate: np.ndarray, a: np.ndarray, amount: float,
               *, ipd: float | None = None) -> np.ndarray:
    """
    Cho ánh sáng của nền mới tràn vào rìa chủ thể. `a` là alpha CHỦ THỂ.

    ==========================================================================================
    MẶT NẠ PHẢI MẠNH NHẤT Ở NGAY BÊN TRONG MÉP, KHÔNG PHẢI TẠI MÉP
    ==========================================================================================
    Công thức:  `dải = α · (1 − mờ(α))`

    Đọc từng vế: sâu trong chủ thể thì `α = 1` và `mờ(α) = 1` nên dải bằng 0 — mặt người không
    bị hắt sáng. Ngoài nền thì `α = 0` nên dải bằng 0 — nền mới không bị chồng thêm chính nó.
    Chỉ ở dải ngay BÊN TRONG mép thì `α` còn 1 mà `mờ(α)` đã tụt xuống, và dải đạt cực đại.

    Cách hiển nhiên hơn — lấy `mờ(α) − α` — cho dải nằm ngay BÊN NGOÀI mép, tức là bôi sáng lên
    chính nền mới. Trên nền tối nó tạo một quầng sáng quanh người, đúng vẻ "ghép vụng" mà bước
    này sinh ra để xoá.

    ==========================================================================================
    CỘNG KIỂU `SCREEN`, KHÔNG PHẢI CỘNG THẲNG
    ==========================================================================================
    `screen(x, y) = 1 − (1−x)(1−y)` không bao giờ vượt 1.0 dù cộng bao nhiêu lớp. Cộng thẳng thì
    một mép tóc vốn đã sáng gặp một nền trắng là cháy trắng ngay, và vùng cháy đó có hình dạng
    của mặt nạ — một đường viền trắng chạy quanh đầu. Đó là cách hỏng tệ nhất có thể, vì nó chỉ
    hiện ra trên đúng những tấm nền sáng mà người dùng hay chọn nhất.

    Ánh sáng tràn vào lấy từ `mờ(plate)` chứ không phải `plate` sắc nét: ánh sáng hắt là khuếch
    tán, lấy nguyên chi tiết của nền mà hắt vào tóc thì ra một bản sao mờ của hậu cảnh nằm trên
    người.
    """
    k = _num(amount, 0.0, 0.0, 100.0) / 100.0
    if k <= 0.0:
        return comp
    r = _px(a.shape, WRAP_RADIUS_LONG, ipd)
    if r < 0.5:
        return comp
    soft = cv2.GaussianBlur(a, (0, 0), r, borderType=cv2.BORDER_REPLICATE)
    band = np.clip(a * (1.0 - soft), 0.0, 1.0)
    # Chuẩn hoá về đỉnh 1: `α·(1−mờ(α))` đạt cực đại quanh 0.25 với một mép lý tưởng, và con số
    # đó còn đổi theo độ dốc của mép. Không chuẩn hoá thì cùng một giá trị thanh trượt cho hai
    # cường độ khác nhau trên tóc mềm và trên vai cứng.
    peak = float(band.max())
    if peak < 1e-4:
        return comp
    band = (band / peak)[..., None]
    light = cv2.GaussianBlur(plate, (0, 0), r * 1.6, borderType=cv2.BORDER_REPLICATE)
    # Kẹp riêng thừa số `(1 − comp)` về ≥ 0: với pixel mang headroom > 1.0 (bước màu được phép
    # đẩy lên trước clip cuối), `1 − comp` ÂM và phép "tràn sáng" thành phép HÚT sáng — đo được
    # rìa tụt 0.19 khi comp = 1.2. Kẹp thừa số chứ không kẹp `comp`: giá trị headroom của ảnh
    # đi qua nguyên vẹn, chỉ lượng sáng cộng thêm là bị chặn sàn 0.
    return comp + np.maximum(1.0 - comp, 0.0) * light * (band * k)


#: Ô caro nền trong suốt: cỡ ô theo tỉ lệ cạnh dài, hai mức xám của Photoshop.
#:
#: Theo tỉ lệ ảnh chứ không theo pixel — cùng bất biến với mọi thứ khác: preview 1600px và
#: preview 900px (khổ nháp lúc kéo thanh) phải cho ô caro trông CÙNG cỡ khi xem vừa khung, nếu
#: không mỗi lần app đổi khổ nháp là tấm caro nhảy cỡ, trông như ảnh bị zoom.
CHECKER_STEP_LONG = 1.0 / 72.0
#: Hai mức XÁM TỐI sát nhau, không phải cặp trắng–xám của Photoshop. Người dùng gọi thẳng cặp
#: cũ là "rất xấu và lỗi thời" — và họ đúng về lý do: app này nền tối (#1b1b23), một tấm caro
#: trắng chói giữa khung là mảng sáng nhất màn hình, nó tranh mắt với chính bức ảnh. Hai mức
#: 0.132/0.168 (≈ #5f5f5f/#6b6b6b sau gamma) nói cùng một câu "chỗ này trống" bằng giọng của
#: giao diện — kiểu Figma/Resolve bản tối. Ô cũng nhỏ lại (1/72 cạnh dài): caro là ký hiệu nền,
#: không phải hoạ tiết.
CHECKER_LIGHT, CHECKER_DARK = 0.168, 0.132


def checker_plate(shape: tuple) -> np.ndarray:
    """
    Tấm nền caro — quy ước phổ quát cho "chỗ này trong suốt", từ Photoshop tới Figma.

    Nó CHỈ xuất hiện trong PREVIEW. Bản xuất PNG mang kênh alpha thật và không có một ô caro
    nào trong file; đây là một trong rất ít chỗ preview được PHÉP khác export, vì thứ nó hiển
    thị (sự trong suốt) không tồn tại trong không gian ba kênh của một khung preview JPEG.
    """
    h, w = int(shape[0]), int(shape[1])
    step = max(4, int(round(max(h, w) * CHECKER_STEP_LONG)))
    yy = (np.arange(h) // step)[:, None]
    xx = (np.arange(w) // step)[None, :]
    cells = ((yy + xx) % 2).astype(np.float32)
    plate = CHECKER_DARK + (CHECKER_LIGHT - CHECKER_DARK) * cells
    return np.repeat(plate[..., None], 3, axis=2).astype(np.float32)


#: Bán kính lề quanh mỗi điểm chấm khi cắt vùng inpaint, tính theo bội số bán kính điểm.
SPOT_PAD = 3.0


def remove_spots(img: np.ndarray, alpha_bg: np.ndarray | None, spots) -> np.ndarray:
    """
    Xoá các ĐIỂM NGƯỜI DÙNG CHẤM trên phông — lưới an toàn cho những gì AI dò sót.

    `clean_backdrop` tự động là phép khớp mặt đa thức: nó xoá được nếp vải và loang sáng, nhưng
    một hạt bụi 6 pixel hay một vết ố nhỏ nằm dưới ngưỡng dò của nó. Người dùng nhìn thấy chúng
    ngay — và trước bản này họ không có công cụ nào ngoài việc mở Photoshop.

    Mỗi điểm inpaint bằng Telea trên MẢNH CẮT quanh điểm (không phải cả ảnh — inpaint toàn khung
    ở 44.8 MP là hàng giây cho một chấm 10px), rồi trộn lại bằng mặt nạ tròn CÓ LÔNG VŨ. Nhân
    thêm alpha nền nếu có: điểm chấm đè lên tóc thì phần tóc được giữ nguyên — người dùng chấm
    hơi lệch tay không được phép ăn vào chủ thể.

    Inpaint chạy trên u8 nên vùng vá mất headroom >1.0. Chấp nhận và ghi rõ: vùng vá là PHÔNG
    và chỉ rộng vài chục pixel; đổi lấy chất lượng inpaint của OpenCV là rẻ. Phần ảnh ngoài
    mặt nạ trộn không đi qua u8 nên headroom toàn ảnh còn nguyên.
    """
    if not spots:
        return img
    h, w = img.shape[:2]
    long_edge = float(max(h, w))
    out = img
    changed = False
    try:
        flat = [float(v) for v in spots]
    except (TypeError, ValueError):
        return img
    for i in range(0, len(flat) - 2, 3):
        x, y, r = flat[i], flat[i + 1], flat[i + 2]
        if not (np.isfinite(x) and np.isfinite(y) and np.isfinite(r)):
            continue
        cx, cy = x * w, y * h
        rp = float(np.clip(r, 0.002, 0.08)) * long_edge
        pad = int(round(rp * SPOT_PAD))
        x0, x1 = max(0, int(cx - pad)), min(w, int(cx + pad) + 1)
        y0, y1 = max(0, int(cy - pad)), min(h, int(cy + pad) + 1)
        if x1 - x0 < 4 or y1 - y0 < 4:
            continue
        if not changed:
            out = img.copy()
            changed = True
        crop = out[y0:y1, x0:x1]
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        d = np.hypot(xx - cx, yy - cy)
        hard = (d <= rp).astype(np.uint8)
        if not hard.any():
            continue
        # Lông vũ nửa bán kính: một mép vá cứng trên phông mượt là một vòng tròn nhìn thấy được.
        m = np.clip(1.0 - (d - rp) / max(rp * 0.5, 1.0), 0.0, 1.0)
        if alpha_bg is not None:
            m = m * alpha_bg[y0:y1, x0:x1]
        u8 = np.clip(crop * 255.0, 0, 255).astype(np.uint8)
        fixed = cv2.inpaint(u8, hard, max(3, int(rp * 0.6)), cv2.INPAINT_TELEA)
        out[y0:y1, x0:x1] = crop + (fixed.astype(np.float32) / 255.0 - crop) * m[..., None]
    return out


#: Ngưỡng "giống phông" theo khoảng cách Lab có trọng số: dưới T0 chắc chắn là nền sót, trên T1
#: chắc chắn là chủ thể, giữa hai mức chuyển mềm. Trọng số dìm kênh L xuống một nửa vì vệt nền
#: sót thường nằm trong BÓNG — tối hơn phông thật nhưng cùng SẮC.
SPOT_MATCH_T0, SPOT_MATCH_T1 = 9.0, 22.0


#: Lá chắn da cho cọ rà: hole bị nhân với `1 − SPOT_SKIN_SHIELD·skin`. 0.9 chứ không phải 1.0 —
#: prior của model 256px LEM vài pixel sang nền thật quanh biên người; chặn tuyệt đối theo prior
#: là vệt nền sát ngón tay không bao giờ xoá được, tức giết đúng ca chính của công cụ.
SPOT_SKIN_SHIELD = 0.9


def _skin_shield_from(field) -> np.ndarray | None:
    """
    Mặt phẳng DA (mặt + thân: cổ, ngực, NGÓN TAY) từ một `segment.SkinField` đã cache, cho lá
    chắn của `punch_spots`. Trả None khi không có field — cọ chạy như cũ, không đòi hỏi gì.

    Cố ý KHÔNG cộng lớp hair: vệt nền sót hay nằm sát tóc, prior tóc 256px lem sang nền sẽ chặn
    đúng chỗ người dùng đang cố xoá. Việc "giữ sợi tóc" là bài riêng của phần tinh biên matte,
    với phép đo riêng — không giải bằng cách nhét thêm một lớp vào lá chắn này.
    """
    if field is None:
        return None
    try:
        face = np.asarray(field.face, np.float32)
        body = np.asarray(field.body, np.float32)
        if face.shape != body.shape:
            return None
        return np.clip(face + body, 0.0, 1.0)
    except Exception:
        return None


def punch_spots(a: np.ndarray, spots, img: np.ndarray | None = None,
                ipd: float | None = None, skin: np.ndarray | None = None) -> np.ndarray:
    """
    LÀM KỸ LẠI mặt nạ trong vùng người dùng RÀ CỌ — bước hai của việc tách nền, kiểu Photoshop.

    ==========================================================================================
    BA VÒNG PHẢN HỒI ĐỊNH HÌNH HÀM NÀY — giữ lại vì mỗi vòng loại một cách làm nghe rất hợp lý
    ==========================================================================================
    v1  đục mù mọi pixel trong vòng — bác: "nó chỉ là eraser, xoá luôn cả chủ thể".
    v2  so màu với MỘT mốc phông trung vị mỗi điểm, lông vũ tròn — đúng hướng nhưng: mốc đơn
        không theo nổi phông có dốc sáng, và lông vũ TRÒN cắt ngang cạnh thật của tóc/tay.
    v3  (bản này) người dùng chốt cơ chế: "dùng chuột RÀ lại vùng cần chi tiết, xoá kĩ hơn ở
        những vùng TIẾP GIÁP, thuật toán cần xịn hơn". Ba nâng cấp tương ứng:

        1. Vùng rà là MỘT nét cọ (nhiều điểm liền nhau) — gộp thành một mặt nạ nét, xử lý một
           lần, không phải N vòng tròn rời.
        2. Mốc phông là TRƯỜNG per-pixel từ tích chập chuẩn hoá (`_local_background` — đúng bộ
           đồ nghề của khử ám màu): phông dốc sáng, có bóng đổ vẫn có mốc đúng tại từng chỗ.
        3. Biên quyết định đi qua GUIDED FILTER với chính ảnh làm guide (`matting.refine`) —
           mép đục BÁM CẠNH THẬT của tóc/ngón tay thay vì viền tròn của cây cọ. Đây chính là
           "xoá kĩ ở vùng tiếp giáp".

    Vẫn giữ luật im lặng: chỗ nào quanh đó không có bằng chứng phông (tổng trọng số nền quá
    thấp) thì không đục — thiếu bằng chứng mà vẫn xoá là quay lại v1.
    """
    if not spots:
        return a
    try:
        flat = [float(v) for v in spots]
    except (TypeError, ValueError):
        return a
    if img is None or img.ndim != 3:
        return a
    h, w = a.shape[:2]
    long_edge = float(max(h, w))

    # ── 1. Mặt nạ NÉT CỌ: hợp các đĩa mềm, kèm hộp bao để mọi bước sau chạy trên mảnh cắt ──
    stroke = np.zeros((h, w), np.float32)
    x0, y0, x1, y1 = w, h, 0, 0
    max_rp = 0.0
    any_pt = False
    for i in range(0, len(flat) - 2, 3):
        x, y, r = flat[i], flat[i + 1], flat[i + 2]
        if not (np.isfinite(x) and np.isfinite(y) and np.isfinite(r)):
            continue
        cx, cy = x * w, y * h
        rp = float(np.clip(r, 0.002, 0.08)) * long_edge
        pad = int(round(rp * 1.6))
        ax0, ax1 = max(0, int(cx - pad)), min(w, int(cx + pad) + 1)
        ay0, ay1 = max(0, int(cy - pad)), min(h, int(cy + pad) + 1)
        if ax1 - ax0 < 2 or ay1 - ay0 < 2:
            continue
        yy, xx = np.mgrid[ay0:ay1, ax0:ax1].astype(np.float32)
        d = np.hypot(xx - cx, yy - cy)
        disc = np.clip(1.0 - (d - rp * 0.7) / max(rp * 0.4, 1.0), 0.0, 1.0)
        np.maximum(stroke[ay0:ay1, ax0:ax1], disc, out=stroke[ay0:ay1, ax0:ax1])
        x0, y0 = min(x0, ax0), min(y0, ay0)
        x1, y1 = max(x1, ax1), max(y1, ay1)
        max_rp = max(max_rp, rp)
        any_pt = True
    if not any_pt:
        return a
    # Nới hộp bao THEO CỠ CỌ, không phải một hằng số: bằng chứng phông cho một vệt nằm sâu
    # trong vùng chủ thể (giữa cằm và tay) nằm cách nét cọ nhiều lần bán kính. Bản đầu nới cố
    # định 4% cạnh dài — hộp lọt thỏm trong vùng da, cổng bằng chứng đóng, và công cụ im lặng
    # đúng chỗ nó sinh ra để xử lý. Đo được trên ca chuẩn: hộp [149..232] toàn da, nền thật ở
    # x>240.
    m = int(round(max(0.05 * long_edge, 3.5 * max_rp)))
    x0, y0 = max(0, x0 - m), max(0, y0 - m)
    x1, y1 = min(w, x1 + m), min(h, y1 + m)

    ca = np.ascontiguousarray(a[y0:y1, x0:x1], dtype=np.float32)
    ci = np.ascontiguousarray(np.clip(img[y0:y1, x0:x1], 0.0, 1.0), dtype=np.float32)
    cs = stroke[y0:y1, x0:x1]

    # ── 2. Trường mốc phông per-pixel + cổng bằng chứng ──────────────────────────────────
    # Tích chập chuẩn hoá với sigma phủ CẢ hộp: tử số gom màu của pixel nền, mẫu số gom trọng
    # số nền. Chia nhau ra được "màu phông kỳ vọng tại đây" — kể cả tại một vệt nằm giữa vùng
    # da, vì phép chia chỉ nghe pixel nền, còn khoảng cách chỉ làm yếu MẪU SỐ.
    #
    # Và chính mẫu số đó là CỔNG: nó đo đúng nghĩa đen "bao nhiêu bằng chứng phông với tới
    # pixel này". Rà giữa lòng khuôn mặt thì mẫu số ~0 ở mọi pixel → im lặng; rà lên vệt cách
    # nền thật 60px thì mẫu số ~0.15 → đủ mở. Bản trước lấy blur bán kính nhỏ của trọng số nền
    # làm cổng — một phép đo CỤC BỘ cho một câu hỏi KHÔNG cục bộ, và nó đóng cổng oan.
    bgw = np.clip(1.0 - ca, 0.0, 1.0)
    sig = 0.30 * float(max(ci.shape[:2]))
    num = cv2.GaussianBlur(ci * bgw[..., None], (0, 0), sig, borderType=cv2.BORDER_REPLICATE)
    den = cv2.GaussianBlur(bgw, (0, 0), sig, borderType=cv2.BORDER_REPLICATE)
    est = num / np.maximum(den[..., None], 1e-4)
    gate = np.clip((den - 0.015) / 0.06, 0.0, 1.0)

    lab_i = core.to_lab(ci)
    lab_e = core.to_lab(np.clip(est, 0.0, 1.0))
    dL = (lab_i[..., 0] - lab_e[..., 0]) * 0.5
    da_ = lab_i[..., 1] - lab_e[..., 1]
    db_ = lab_i[..., 2] - lab_e[..., 2]
    dist = np.sqrt(dL * dL + da_ * da_ + db_ * db_)
    match = np.clip((SPOT_MATCH_T1 - dist) / (SPOT_MATCH_T1 - SPOT_MATCH_T0), 0.0, 1.0)

    hole = cs * match * gate

    # ── 2b. LÁ CHẮN DA — nguồn bằng chứng ĐỘC LẬP thứ hai, không phải nới ngưỡng ─────────────
    # Phản hồi thật: "khi xử lý các vùng biên chi tiết như ngón tay, thuật toán vẫn ăn nhẹ vào
    # phần da". Vì sao khớp màu không đủ: pixel BIÊN của ngón tay là blend da+phông (alpha mềm
    # của BiRefNet), màu trung gian của nó rơi vào dải khớp của mốc phông → thành "vệt nền" oan.
    # Không hạ SPOT_MATCH để chữa (hạ là vệt thật cũng thoát); thay vào đó hỏi một nhân chứng
    # KHÁC: mặt phẳng face+body-skin của MediaPipe multiclass — model phân người, không phân
    # màu, nên nó không bị màu-trung-gian đánh lừa. `skin=None` (người gọi không có segmenter)
    # thì hành vi y như trước — chữ ký cũ, bài kiểm cũ, không đổi một bit.
    if skin is not None:
        try:
            sk = np.asarray(skin, np.float32)
            if sk.shape[:2] != a.shape[:2]:
                sk = cv2.resize(sk, (w, h), interpolation=cv2.INTER_LINEAR)
            sk = np.clip(sk[y0:y1, x0:x1], 0.0, 1.0)
            if np.all(np.isfinite(sk)):
                hole *= 1.0 - SPOT_SKIN_SHIELD * sk
        except Exception:
            pass  # lá chắn là phần thưởng — hỏng thì cọ vẫn chạy như khi không có segmenter

    if float(hole.max()) <= 1e-3:
        return a

    # ── 3. Biên bám cạnh thật: guided filter với ảnh làm guide, rồi GIAM trong nét cọ ────
    # `matting.refine` là đúng bộ tinh biên mà cả engine dùng cho mặt nạ da — mép đục vì thế
    # nói cùng một thứ tiếng với mọi biên khác. Giam lại bằng nét cọ nở nhẹ vì guided filter
    # được phép "bò" theo cạnh ra ngoài — bò xa khỏi chỗ người dùng rà là đổi công cụ thành
    # auto-magic, đúng thứ họ vừa rời bỏ.
    try:
        from . import matting
        refined = np.clip(matting.refine(hole, ci, ipd), 0.0, 1.0)
        cage = cv2.GaussianBlur(cs, (0, 0), max(1.0, 0.008 * long_edge),
                                borderType=cv2.BORDER_REPLICATE)
        hole = np.minimum(refined, np.clip(cage * 1.4, 0.0, 1.0))
    except Exception:
        hole = cv2.GaussianBlur(hole, (0, 0), 1.2, borderType=cv2.BORDER_REPLICATE)

    out = a.copy()
    out[y0:y1, x0:x1] = ca * (1.0 - hole)
    return out


def replaces(p: BackgroundParams | None) -> bool:
    """
    Có đổi nền không. Đây là cổng quyết định có trả 9 giây cho `subject.detect` hay không.

    `gradient` là CÓ, và không kèm điều kiện nào — khác `image`, nó không phụ thuộc một file nào
    trên đĩa nên không có ca "chọn chế độ rồi mà vẫn chưa đổi được nền". Bỏ sót nó ở đây là cách
    hỏng im lặng đúng nghĩa: `_plate` dựng tấm nền hoàn hảo, còn `apply()` không bao giờ hỏi tới
    vì `touched()` (vốn hỏi lại chính `replaces`) đã trả `False` và trả nguyên ảnh vào.
    """
    if p is None:
        return False
    mode = str(getattr(p, "mode", "keep") or "keep").lower()
    # `transparent` CÓ ở đây dù nó không ghép lên gì cả. Lý do: nó vẫn cần đúng cái mặt nạ ấy —
    # để tạo hình biên (`edge_shift`, `edge_feather`) và để KHỬ ÁM MÀU nền cũ khỏi kênh RGB.
    # Bỏ nó ra thì một cutout chụp trên phông xanh xuất ra vẫn còn nguyên viền ám xanh quanh
    # tóc, và người dùng chỉ phát hiện khi đã dán nó lên một nền khác.
    if mode in ("color", "gradient", "transparent"):
        return True
    return mode == "image" and bool(getattr(p, "image_path", ""))


#: Các thanh làm phép đổi nền ĐỌC MÀU của chủ thể — bật một thanh là `ghep_tuyen_tinh` sai. App chép đúng danh sách
#: này ở `lutGhepDuoc` (`app/src/lib/lutKeo.ts`); `tests/test_lut_ghep.py` canh hai bên trùng nhau.
THANH_GHEP_DOC_MAU = ("spill", "light_wrap", "blur", "clean_backdrop", "unify_lighting", "debanding", "shadow_backdrop")


def ghep_tuyen_tinh(p: BackgroundParams | None) -> bool:
    """
    Phép đổi nền của công thức này có TUYẾN TÍNH theo ảnh chủ thể không — `out = F·sub + plate·(1−sub)` với `sub`
    và `plate` KHÔNG phụ thuộc màu của F (25/09, lớp LUT kéo màu trên công thức thay nền — `Session.alpha_ghep`).

    Đúng khi đang thay nền (`replaces`) và mọi bước chạm vào kết quả ghép theo MÀU đều tắt: khử ám (`spill` đọc F),
    hắt sáng mép (`light_wrap`), làm mờ phông (độ sâu đọc ảnh đã ghép), ba thanh làm sạch/khử dải (khớp mặt trên ảnh
    đã ghép), và cọ rà (`spots` đục mặt nạ theo ảnh). Một trong số đó bật ⇒ False ⇒ app kéo màu bằng khung nét như cũ.
    Bản sao phía app: `lutGhepDuoc` (`lib/lutKeo.ts`) — hai bên phải cùng danh sách.
    """
    if p is None or not replaces(p):
        return False
    so = lambda k: float(getattr(p, k, 0.0) or 0.0)  # noqa: E731
    try:
        if any(so(k) > 0.0 for k in THANH_GHEP_DOC_MAU):
            return False
    except (TypeError, ValueError):
        return False
    return not getattr(p, "spots", None)


def needs_matte(p: BackgroundParams | None) -> bool:
    """
    Có cần mặt nạ CHỦ THỂ (BiRefNet, ~9–11 giây một lần mỗi ảnh) không.

    RỘNG HƠN `replaces()` đúng một trường hợp: thanh **Background Blur**. Và đây là chỗ hai câu
    hỏi tách đôi, nên phải nói rõ vì sao chúng không còn là một:

        `replaces(p)`     "có VỨT phông cũ đi không" — quyết định có dựng tấm nền mới, có khử ám
                          màu, có đục lỗ mặt nạ theo cọ rà. Ngữ nghĩa này KHÔNG đổi.
        `needs_matte(p)`  "có cần biết biên người ở mức SỢI TÓC không" — quyết định có trả 9 giây.

    Trước bản này thanh `blur` chạy trên mặt nạ nền MediaPipe 256² ở chế độ `keep`, và đó là một
    lỗi ĐO ĐƯỢC chứ không phải một lựa chọn: trên demo_train_7 @1600px, so hai mặt nạ TRONG dải
    sợi tóc (0.05 < α_matte < 0.95, chiếm 1.49% khung),

        lệch trung bình 0.177, lệch lớn nhất 0.934

    và ảnh mờ ra khác nhau tới 0.587 trên thang 0..1 ở 2.30% khung. Nói bằng thứ nhìn thấy được:
    mask thô coi cả búi tóc bay là MỘT KHỐI, nên nó hoặc làm mờ luôn sợi tóc, hoặc để lại một
    quầng nền nét quanh đầu. Cả hai đều là dấu hiệu "ảnh cắt dán" mà cả tab này sinh ra để tránh.

    Xoá phông kiểu ống kính mở là việc mà BIÊN LÀ TẤT CẢ — đúng như đổi nền. Nên nó trả cùng cái
    giá, và panel phải nói cái giá đó ra (`MatteProgress`).

    KHÔNG mở rộng cho ba thanh làm sạch còn lại: chúng khớp một mặt đa thức bậc 3 trên vùng
    phông, biên lệch vài pixel không dịch nổi một hệ số hồi quy trên 43k mẫu.
    """
    if p is None:
        return False
    if replaces(p):
        return True
    try:
        return float(getattr(p, "blur", 0.0)) > 0.0
    except (TypeError, ValueError):
        return False


def replace(bgr: np.ndarray, p: BackgroundParams | None, fg: np.ndarray | None, *,
            ipd: float | None = None) -> np.ndarray:
    """
    Ghép chủ thể lên nền mới. `fg` là alpha CHỦ THỂ ở đúng khổ của `bgr`.

    THỨ TỰ BA BƯỚC LÀ MỘT PHẦN CỦA THUẬT TOÁN:

      1 tạo hình alpha   co/nở rồi làm mềm — phải TRƯỚC khử ám màu, vì khử ám màu giải phương
                         trình trộn theo chính alpha này. Làm sau là giải bằng một alpha khác
                         với alpha dùng để ghép, và sai số hiện ra thành viền.
      2 khử ám màu       trên ảnh GỐC, dùng nền CŨ. Sau khi đã ghép thì nền cũ không còn ở đó
                         nữa để mà trừ đi.
      3 ghép             `out = F·α + plate·(1−α)`.

    KHÔNG NÉM. Thiếu alpha, thiếu file nền, mode lạ — trả lại ảnh vào.
    """
    if not replaces(p) or bgr is None or bgr.ndim != 3:
        return bgr
    if fg is None:
        # KHÔNG có mask ⇒ KHÔNG đổi nền. Đoán bừa là thay cả bức ảnh bằng một mảng màu phẳng —
        # cách hỏng tệ nhất có thể nghĩ ra cho một thanh trượt.
        return bgr
    try:
        plate = _plate(p, bgr.shape[:2])
        if plate is None:
            return bgr
        a = np.asarray(fg, dtype=np.float32)
        if a.shape[:2] != bgr.shape[:2]:
            a = cv2.resize(a, (bgr.shape[1], bgr.shape[0]), interpolation=cv2.INTER_LINEAR)
        if not _finite(a):
            a = np.nan_to_num(a, nan=0.0, posinf=1.0, neginf=0.0)

        a = shape_alpha(a, p, ipd=ipd)
        src = suppress_spill(np.asarray(bgr, dtype=np.float32), a, float(getattr(p, "spill", 0.0)))
        out = src * a[..., None] + plate * (1.0 - a[..., None])
        return out if _finite(out) else bgr
    except Exception:
        return bgr


# --------------------------------------------------------------------------------------
# Bề mặt công khai
# --------------------------------------------------------------------------------------


def touched(p: BackgroundParams | None) -> bool:
    """Có thanh nào khác 0 không. `False` ⇒ `apply()` trả về CHÍNH mảng đầu vào, không sao chép."""
    if p is None:
        return False
    return (float(p.clean_backdrop) != 0.0 or float(p.unify_lighting) != 0.0
            or float(p.debanding) != 0.0 or float(p.blur) != 0.0
            or float(getattr(p, "shadow_backdrop", 0.0)) != 0.0
            or bool(getattr(p, "spots", None))
            or replaces(p))


def alpha_for(bgr: np.ndarray, bd: "Backdrop | None", *, ipd: float | None = None):
    """
    Alpha nền ở đúng khổ của `bgr`, hoặc `None` nếu không có trường.

    Tách ra khỏi `apply()` để `Session` cache được theo khổ render: `Backdrop` độc lập độ phân
    giải nhưng `alpha` thì KHÔNG, và ở 45 MP dựng nó là phần đắt thứ hai sau chính segmenter.
    """
    if bd is None:
        return None
    try:
        return bd.alpha(bgr.shape[:2], guide=bgr, ipd=ipd)
    except Exception:
        return None


def apply(bgr: np.ndarray, p: BackgroundParams | None, *,
          backdrop: "Backdrop | None" = None, field=None,
          alpha: np.ndarray | None = None, subject_alpha: np.ndarray | None = None,
          ipd: float | None = None, step: float = QUANT_STEP,
          preview: bool = False) -> np.ndarray:
    """
    Áp cả bốn thanh lên một ảnh float32 BGR 0..1 (hoặc ảnh xám). Trả mảng mới, CHƯA clip.

    `backdrop`  `Backdrop` đã cache — thứ `Session` phải giữ. Không có thì hàm tự gọi `measure()`,
                đúng nhưng mất thêm ~138 ms MỖI lần gọi, tức mỗi lần kéo slider.
    `field`     một `segment.SkinField` đã cache; chỉ dùng được nếu nó mang mặt phẳng nền — cùng
                quy ước tên với `masks.skin(field=..., parse=...)`.
    `alpha`     alpha nền dựng sẵn ở ĐÚNG khổ của `bgr` — đường nhanh nhất, bỏ luôn `_refine`.
    `subject_alpha`  alpha CHỦ THỂ từ `subject.at()` (BiRefNet + `matting.refine`), ở đúng khổ
                của `bgr`. Bắt buộc phải có thì mới đổi nền được, VÀ để thanh `blur` cho ra biên
                tóc đúng. Người gọi quyết định có dựng nó hay không bằng `needs_matte(p)` — KHÔNG
                bằng `replaces(p)`, vốn hẹp hơn đúng một trường hợp là thanh blur.
                Khi CÓ, nó cũng thay luôn `alpha` cho ba thanh làm sạch — nó tốt hơn hẳn mask
                MediaPipe, và dùng hai mặt nạ khác nhau cho hai nhóm việc trên cùng một tấm ảnh
                là tự chuốc lấy một đường viền ở chỗ hai mặt nạ bất đồng.
    `ipd`       khoảng cách hai đồng tử tính bằng pixel CỦA `bgr`; chỉ làm trần bán kính tinh
                biên. Không có cũng chạy đúng.
    `step`      bậc lượng tử của ĐẦU RA. Đổi khi nào engine xuất khác 8-bit — xem `QUANT_STEP`.

    THỨ TỰ LÀ MỘT PHẦN CỦA THUẬT TOÁN:
      0 replace         ĐẦU TIÊN, không phải cuối. Nghe ngược, nhưng đây đúng là thứ người dùng
                        muốn: thay nền bằng một tấm ảnh RỒI LÀM MỜ TẤM ẢNH ĐÓ là cách dựng chiều
                        sâu thông dụng nhất. Đặt `replace` ở cuối thì thanh `blur` đi làm mờ cái
                        phông vừa bị vứt đi, và tấm nền mới dán lên nét căng — đúng dấu hiệu cắt
                        dán mà cả nhóm ba thanh tinh biên sinh ra để tránh.
      0b shadow_backdrop  khử bóng NGƯỜI hắt lên phông (`backdrop_shadow.khu`) — trước cả
                        `clean`, vì cả hai thanh dưới khớp mặt đa thức trên chính vùng nền và
                        một cái bóng phủ 7–12% diện tích nền kéo tụt mặt ấy. Bỏ qua khi đang
                        đổi nền: cái phông mang bóng vừa bị vứt đi ở bước 0.
      1 clean_backdrop  xoá nếp gấp — phải trước `unify`, vì `unify` chia cho mặt sáng và một
                        nếp gấp còn nguyên sẽ bị phép chia đó khuếch đại thêm.
      2 unify_lighting  làm phẳng chính mặt sáng đó.
      3 debanding       SAU hai bước trên: cả hai đều tạo ra dải chuyển mượt hơn, tức tạo ra
                        thêm banding. Chạy debanding trước chúng là chữa bệnh chưa phát.
      4 blur            CUỐI trong nhóm làm sạch. Nó thay hẳn nội dung hậu cảnh, nên mọi phép sửa
                        phông chạy sau nó đều là công đổ xuống sông. Ba việc con, đúng thứ tự:
                        · `_blur_curve` uốn thanh trượt sang bán kính (D3) — trần KHÔNG đổi;
                        · `depth_map` + `depth_scale` cho bán kính RIÊNG từng pixel (D1);
                        · `_bg_grain` trả hạt về đúng phần vừa bị mờ (D2) — SAU phép mờ, vì
                          hạt rải trước sẽ bị chính phép mờ đó xoá đi.

    KHÔNG NÉM. Mọi hỏng hóc — thiếu model, không có nền, ảnh 1×1, guide NaN — trả về ảnh vào.
    """
    if not touched(p):
        return bgr
    if bgr is None or not hasattr(bgr, "shape") or bgr.ndim < 2 or bgr.size == 0:
        return bgr

    try:
        out = np.asarray(bgr, dtype=np.float32)
        sub = None
        if subject_alpha is not None:
            sub = np.asarray(subject_alpha, dtype=np.float32)
            if sub.shape[:2] != out.shape[:2]:
                sub = cv2.resize(sub, (out.shape[1], out.shape[0]),
                                 interpolation=cv2.INTER_LINEAR)
            if not _finite(sub):
                sub = np.nan_to_num(sub, nan=0.0, posinf=1.0, neginf=0.0)
            sub = shape_alpha(np.clip(sub, 0.0, 1.0), p, ipd=ipd)
            # Đục điểm chấm TRƯỚC phép ghép: khi đang đổi nền, một điểm chấm nghĩa là "chỗ này
            # là NỀN dù mặt nạ nói gì" — xem `punch_spots`. Ở chế độ keep thì nhánh dưới inpaint
            # như cũ; hai nghĩa, một công cụ, chọn theo việc đang làm.
            if getattr(p, "spots", None) and replaces(p):
                sub = punch_spots(sub, p.spots, img=out, ipd=ipd,
                                  skin=_skin_shield_from(field))

        if replaces(p) and sub is not None:
            # Khử ám màu chạy TRƯỚC và chạy cho MỌI chế độ, kể cả `transparent`. Nó gỡ màu nền
            # CŨ ra khỏi chủ thể, nên nó phải xảy ra khi nền cũ vẫn còn ở đó — sau khi ghép thì
            # không còn gì để trừ đi nữa.
            out = suppress_spill(out, sub, float(getattr(p, "spill", 0.0)))
            plate = _plate(p, out.shape[:2])
            if plate is not None:
                out = out * sub[..., None] + plate * (1.0 - sub[..., None])
                # SAU khi ghép, không phải trước: ánh sáng tràn vào là thứ nằm TRÊN kết quả cuối.
                # Làm trước thì phép ghép ngay sau đó nhân nó với alpha và xoá gần hết ở đúng chỗ
                # nó cần mạnh nhất — rìa, nơi alpha nhỏ.
                out = light_wrap(out, plate, sub, float(getattr(p, "light_wrap", 0.0)), ipd=ipd)
            # `plate is None` là chế độ `transparent`. Bản XUẤT mang kênh alpha thật (ghi ở
            # `pipeline.render_file`), còn PREVIEW thì ghép lên tấm caro — quy ước phổ quát cho
            # "chỗ này trong suốt". Trước bản này preview của chế độ None trông Y HỆT Keep, và
            # người dùng kết luận đúng như họ thấy: "nó hiện ra giống keep". Một khung preview
            # JPEG không mang alpha được, nên caro là cách duy nhất để sự trong suốt NHÌN
            # THẤY ĐƯỢC trước khi bấm xuất.
            #
            # KHÔNG light_wrap trên caro: caro không phải ánh sáng, nó là ký hiệu.
            #
            # RÀNG ĐÚNG CHẾ ĐỘ, không suy từ `plate is None`: `_plate` cũng trả `None` khi chế
            # độ là `image` mà file nền đọc không được — ca đó hợp đồng là GIỮ NGUYÊN ảnh
            # (xem `test_missing_image_is_silent`), không phải hiện caro.
            elif preview and str(getattr(p, "mode", "")).lower() == "transparent":
                out = out * sub[..., None] + checker_plate(out.shape[:2]) * (1.0 - sub[..., None])

        # ── ẢNH DÙNG ĐỂ ĐỌC ĐỘ SÂU — CHỐT Ở ĐÂY, KHÔNG Ở NGAY TRƯỚC `_blur` ─────────────────
        # Chốt SAU bước đổi nền vì nếu người dùng dán một tấm nền khác thì hình học của khung đã
        # là hình học MỚI; đọc độ sâu của cái phông vừa bị vứt đi là điều khiển độ mờ bằng một
        # bức ảnh không còn ở đó.
        #
        # Chốt TRƯỚC clean/unify/deband vì bộ nhớ đệm độ sâu khoá theo NỘI DUNG ảnh (`_depth_key`).
        # Đặt sau ba thanh đó thì mỗi nấc kéo `clean_backdrop` sinh ra một nội dung mới, trượt
        # đệm, và trả lại 234 ms cho MỖI khung — trong khi ba thanh ấy không dời một mặt phẳng
        # độ sâu nào. Đây là ranh giới "phụ thuộc ẢNH / phụ thuộc SLIDER" mà `Session` dựng lên.
        depth_src = out

        a = alpha
        if sub is not None:
            # Mask CHỦ THỂ đã tinh ở khổ thật thì tốt hơn hẳn mask nền MediaPipe 256². Dùng nó
            # cho cả ba thanh làm sạch: hai mặt nạ khác nhau trên cùng một tấm ảnh sẽ bất đồng
            # ở đâu đó, và chỗ bất đồng hiện ra thành một đường viền.
            a = 1.0 - sub
        if a is None:
            bd = backdrop if backdrop is not None else measure(bgr, field=field)
            a = alpha_for(bgr, bd, ipd=ipd)
        if a is None and not replaces(p):
            # KHÔNG có mask nền ⇒ KHÔNG đụng vào ảnh. Đoán bừa "cả khung là nền" sẽ làm mờ khuôn
            # mặt, và đó là cách hỏng tệ hơn nhiều so với một thanh trượt im lặng.
            return bgr
        if a is None:
            return out if _finite(out) else bgr
        a = np.asarray(a, dtype=np.float32)
        if a.shape[:2] != bgr.shape[:2]:
            # Alpha sai khổ là lỗi của người gọi, nhưng ném ở đây thì một tấm ảnh lạ làm hỏng cả
            # lô. Đưa về đúng khổ rồi chạy tiếp — cùng cách xử lý với `segment.SkinField.alpha`.
            a = cv2.resize(a, (bgr.shape[1], bgr.shape[0]), interpolation=cv2.INTER_LINEAR)
        if not _finite(a):
            a = np.nan_to_num(a, nan=0.0, posinf=1.0, neginf=0.0)
        # `np.clip(...)` CẤP PHÁT MỚI, không `out=a`. `alpha` là mảng mà `Session` CACHE và dùng
        # lại cho mọi lần kéo thanh trượt; kẹp tại chỗ là ghi đè lên dữ liệu của người gọi. Ở đây
        # nó vô hại về giá trị (kẹp là luỹ đẳng, và `segment._refine` vốn đã trả 0..1) nhưng
        # nguyên tắc "không sửa mảng của người gọi" là thứ chỉ cần vi phạm một lần là sinh ra lỗi
        # không tìm được. Giá: một mảng 179 MB ở khổ xuất, 7 MB ở preview.
        a = np.clip(a, 0.0, 1.0)

        # ── ĐIỂM NGƯỜI DÙNG CHẤM: TRƯỚC clean/unify ─────────────────────────────────────
        # Trước vì hai lý do đo được: (1) một hạt bụi tối nằm trong dữ liệu khớp mặt đa thức sẽ
        # kéo lệch mặt đó quanh nó; (2) `unify` CHIA cho mặt sáng — chia xong rồi mới vá là vá
        # một phiên bản đã bị khuếch đại của vết bẩn.
        spots = getattr(p, "spots", None)
        if spots and not replaces(p):
            # CHỈ ở chế độ giữ phông. Khi đang đổi nền thì điểm chấm đã ĐỤC mặt nạ ở khối trên,
            # và inpaint thêm vào đây là vá lên tấm nền MỚI vừa ghép — vô nghĩa và có thể để
            # lại vệt mờ trên gradient sạch.
            out = remove_spots(out, a, spots)

        clean = float(np.clip(p.clean_backdrop, 0.0, 100.0)) / 100.0
        unify = float(np.clip(p.unify_lighting, 0.0, 100.0)) / 100.0
        deband = float(np.clip(p.debanding, 0.0, 100.0)) / 100.0
        blur_a = float(np.clip(p.blur, 0.0, 100.0)) / 100.0
        bong = float(np.clip(getattr(p, "shadow_backdrop", 0.0), 0.0, 100.0)) / 100.0

        # ── KHỬ BÓNG NGƯỜI TRÊN PHÔNG: TRƯỚC clean/unify, SAU cọ rà ────────────────────
        # TRƯỚC vì `_clean_and_unify` khớp mặt đa thức trên chính vùng nền, và một cái bóng
        # phủ 7–12% diện tích nền KÉO TỤT mặt ấy — chạy sau là đưa cho hai thanh kia một mặt
        # phẳng tham chiếu đã bị bóp méo. Cùng lý do mà cọ rà chạy trước cả hai.
        #
        # KHÔNG chạy khi đang ĐỔI NỀN: cái phông mang bóng vừa bị vứt đi ở bước 0, và tấm nền
        # mới thì không có bóng nào để dò — 130 ms cho một kết quả bằng chính đầu vào.
        #
        # TRẦN RAM: `backdrop_shadow.khu` ném `QuaTran` trên tấm quá khổ. `apply()` KHÔNG NÉM
        # (hợp đồng ghi ở đầu docstring hàm), nên ở đây nó thoái về «không đụng» như mọi hỏng
        # hóc khác của hàm này. Ai cần CÂU nói thì gọi thẳng module — `test_shadow_backdrop`
        # bài 6 canh đúng câu ấy. Trần là 86 triệu điểm ảnh trên máy 16 GB, tức trên cả tấm
        # 45 MP; nó là lan can cho đầu vào bất thường, không phải cổng của việc dùng hằng ngày.
        if bong > 0.0 and not replaces(p):
            try:
                out = backdrop_shadow.khu(out, suc=bong, a_nen=a)
            except Exception:
                pass          # cùng luật 4 của `core.py`: một tấm lạ không làm hỏng cả lô

        if clean > 0.0 or unify > 0.0:
            out = _clean_and_unify(out, _luma(out), a, clean, unify)
        if deband > 0.0:
            out = _deband(out, a, deband, step)
        if blur_a > 0.0:
            # ── ĐƯỜNG CONG THANH TRƯỢT (D3) ────────────────────────────────────────────────
            # ĐÂY là chỗ duy nhất được uốn, và `BLUR_MAX_LONG` KHÔNG bị đụng tới. Xem
            # `_blur_curve`: nửa dưới của thanh nay phủ 0–32.5% bán kính thay vì 0–50%, còn ở
            # 100 bán kính vẫn đúng con số cũ từng chữ số.
            blur_r = _blur_curve(blur_a)
            # ── ĐỘ SÂU THẬT (D1) ───────────────────────────────────────────────────────────
            dq = None
            damt = float(np.clip(getattr(p, "blur_depth", 0.0), 0.0, 100.0)) / 100.0
            if damt > 0.0:
                dq = depth_scale(depth_map(depth_src), a, damt, out.shape[:2])
            out = _blur(out, a, blur_r,
                        bokeh=float(np.clip(getattr(p, "blur_bokeh", 0.0), 0.0, 100.0)) / 100.0,
                        highlights=float(np.clip(getattr(p, "blur_highlights", 0.0),
                                                 0.0, 100.0)) / 100.0,
                        depth=dq)
            # ── TRẢ HẠT VỀ VÙNG VỪA MỜ (D2) ────────────────────────────────────────────────
            # Trọng số = "pixel này mất hạt bao nhiêu", ba thừa số, mỗi thừa số một câu hỏi:
            #   `a`      pixel này có phải nền không          (chủ thể giữ nguyên hạt của nó)
            #   `dq`     nó bị mờ mấy phần                    (nền GẦN mờ ít thì mất ít)
            #   sàn σ    bán kính có đủ để xoá hạt chưa       (xem `BG_GRAIN_SIGMA_FLOOR`)
            gr = float(np.clip(getattr(p, "blur_grain", 0.0), 0.0, 100.0)) / 100.0
            if gr > 0.0:
                # BÁN KÍNH ĐO BẰNG "Ô HẠT", KHÔNG BẰNG PIXEL — và đây là chỗ preview khớp export.
                # Bán kính mờ là một TỈ LỆ cạnh dài, còn ô hạt của `noise.py` cũng là một tỉ lệ
                # cạnh dài (quy về mốc `GRAIN_CELL_REF` = 1600). Chia hai tỉ lệ cho nhau ra một
                # số KHÔNG còn phụ thuộc khổ ảnh. Bản đầu em nhân với `max(H, W)` và đo được
                # trọng số 0.373 ở preview so với 0.817 ở khổ xuất trên CÙNG một giá trị thanh
                # trượt — tức lượng hạt duyệt trên màn hình không phải lượng hạt xuất ra file.
                sig_cell = BLUR_MAX_LONG * blur_r * float(noise.GRAIN_CELL_REF)
                if dq is None:
                    gone = max(0.0, min(1.0, 1.0 - BG_GRAIN_SIGMA_FLOOR / max(sig_cell, 1e-6)))
                    if gone <= 0.0:
                        # Bán kính chưa xoá được hạt nào ⇒ không có gì để trả. Thoát TRƯỚC khi
                        # bốc số ngẫu nhiên: `noise.add` sinh cả một trường khổ ảnh rồi bị nhân
                        # với 0 — 20 triệu mẫu ở khổ xuất, trả cho một kết quả bằng chính đầu vào.
                        gr = 0.0
                    wg = a * np.float32(gone)
                else:
                    s_local = np.maximum(dq * np.float32(sig_cell), np.float32(1e-6))
                    wg = a * np.clip(1.0 - np.float32(BG_GRAIN_SIGMA_FLOOR) / s_local, 0.0, 1.0)
                out = _bg_grain(out, wg, gr)
                del wg
        if not _finite(out):
            # Một NaN lọt xuống dưới sẽ bị mọi phép mờ phía sau lan ra cả bán kính kernel, và ảnh
            # xuất ra sẽ có một mảng đen mà không ai lần được về đây. Thà trả ảnh chưa xử lý.
            return bgr
        return out
    except Exception:
        # Một tấm ảnh lạ trong lô không được phép làm hỏng cả lô. Xem luật 4 ở `core.py`.
        return bgr


nha_model.khai("background", reset, lambda: _depth_session is not None)
