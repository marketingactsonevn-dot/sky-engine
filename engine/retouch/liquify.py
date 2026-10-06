"""
LIQUIFY — kéo nắn TỰ DO bằng cọ. Công cụ đầu tiên của app KHÔNG đi qua landmark.

=================================================================================================
WHY IT HAS NO PROTECTED ZONES — and why nobody should add them "to be careful"
=================================================================================================
Boss decision E3 (§M1 of `docs/BAY-RETOUCH.md`): no protected zones, "completely free, like
Photoshop" — Boss chose against the proposal, and quietly adding protection anyway is forbidden.
So this module does NOT import `protect.py`, does NOT read `Face`, and does not know where eyes,
nose or mouth are. What you drag is what moves.

The ONLY thing kept is INVERTIBILITY of the warp (see "velocity integration" below). That is not
anatomical protection: a self-intersecting map does not give a "stronger effect", it gives garbage
pixels — `cv2.remap` pulls two different places onto one point and the later one wins. Photoshop
also builds Liquify on a non-self-intersecting mesh.

=================================================================================================
ĐƠN VỊ: TỈ LỆ CẠNH DÀI, KHÔNG PHẢI PIXEL, KHÔNG PHẢI IPD
=================================================================================================
The engine measures in IPD (inter-pupil distance) so a 1600 px preview matches an 8192 px export.
Liquify CANNOT use that unit: it deliberately works on photos with no face at all (the convention is
§C-2 of `docs/BAY-RETOUCH.md`). So stroke coordinates are stored as 0..1 fractions of both sides
and the radius as a fraction of the LONG SIDE — the same convention `background.spots` uses.
Resolution invariance is intact; it is anchored to the frame instead of the face.

Hệ quả phải nhớ: nét vẽ neo vào KHUNG. Cắt ảnh sau khi kéo Liquify thì nét nằm lệch. Bước hình
học chạy SAU bước warp trong `pipeline`, nên chuyện này chỉ xảy ra khi người dùng đổi khung cắt
sau lúc nắn — giống hệt điều đã đúng với `background.spots`.

=================================================================================================
LƯU NÉT, KHÔNG LƯU TRƯỜNG — và cái giá của nó
=================================================================================================
Boss decision C3 (§M1 of `docs/BAY-RETOUCH.md`): Liquify lives in the Reshape tab and SAVES every
stroke. Measured:

    trường 1600px lưới 1/16, JSON số thường     252 KB   ← nhét vào `HISTORY_LIMIT=80` = 20 MB/ảnh
    nét vector 200 stamp (x,y,dx,dy,r) JSON       8 KB
    dựng lại trường từ 500 stamp                  29 ms

Nên preset mang DANH SÁCH NÉT và trường được dựng lại mỗi lần cần. Đổi lại: sửa/xoá riêng một
nét được (`enabled=False` là cái nút "tắt nét này"), thứ không làm được nếu chỉ lưu trường.

=================================================================================================
NĂM KIỂU CỘNG, HAI KIỂU SỬA — và vì sao chia làm hai loại (hai kiểu CANH: xem khối kế tiếp)
=================================================================================================
`push` (đẩy — miết ngón tay) lấy VECTOR DI CHUYỂN của chính con trỏ làm vận tốc, nên nó cộng
dồn theo từng chấm dọc nét: kéo dài hơn thì đẩy xa hơn, kéo ngược lại thì trừ đi — đúng cảm
giác ngón tay miết trên đất sét. Vì UI đặt chấm cách nhau một phần bán kính (thanh `Spacing`),
tổng này không phụ thuộc tốc độ tay: cùng một đường kéo cho cùng một kết quả dù kéo nhanh hay
chậm.

`bloat` (phồng) · `pucker` (co) · `twirl` (xoáy thuận) · `twirl_ccw` (xoáy ngược) là công cụ
BẤM — không có vector di chuyển, nên biên độ lấy theo bán kính cọ. Bản đầu cho chúng lấy MAX
trong phạm vi một nét, với lý lẽ "một cú bấm phải có nghĩa xác định". ĐO RA HỎNG: max của hai
trường vector có tâm khác nhau là một trường ĐỨT — ở đường ranh giữa hai chấm, vector nhảy bậc.
Nét bloat mạnh nhất cho **7 766 pixel Jacobian ≤ 0** (det thấp nhất −0.47), tức lưới tự cắt và
`cv2.remap` đắp hai chỗ khác nhau lên cùng một điểm. Cộng thì liên tục theo kiến trúc, và cùng
phép đo cho **0 pixel gấp**.

Cộng cũng không sinh ra cái bẫy đã lo: lớp bắt nét CHỈ đặt chấm mới khi con trỏ đi xa hơn
`Spacing` × bán kính, nên một cú bấm có tay run vẫn chỉ ra 1–3 chấm. Còn kéo dài thì mạnh hơn —
đó chính là điều Photoshop làm khi giữ chuột lâu hơn. Giữ YÊN một chỗ mà vẫn mạnh dần là việc
của thanh `Flow`: nó không phải một con số engine đọc, nó là những chấm TRÙNG TOẠ ĐỘ mà lớp bắt
nét nhả ra theo nhịp đồng hồ khi tay còn giữ chuột. Engine chỉ thấy "nhiều chấm hơn ở cùng chỗ"
và cộng chúng lại — đúng một đường, không có đường thứ hai.

`smooth` (làm mượt) và `erase` (tẩy) KHÔNG cộng gì cả. Chúng là hai phép SỬA chạy trên trường mà
những nét trước đó đã dựng nên:

    smooth  →  v ← v + w·(lọc_thấp(v) − v)     làm dịu chỗ trường gợn, KHÔNG đụng vào ảnh
    erase   →  v ← v·(1 − w)                   trả vùng cọ về trạng thái CHƯA nắn

với `w` là mặt nạ 0..1 do chính vệt cọ vẽ ra (cộng-rồi-chặn-1, nên giữ chuột lâu thì tẩy sạch
dần và biên vẫn mềm). Hệ quả phải nhớ: HAI KIỂU NÀY CHỈ TÁC ĐỘNG LÊN NHỮNG NÉT ĐỨNG TRƯỚC NÓ
trong danh sách — vẽ tẩy rồi mới vẽ đẩy thì nét đẩy còn nguyên, đúng như mọi phần mềm vẽ. Và
`erase` chỉ tẩy phần LIQUIFY: các thanh trượt bóp mặt (71 thanh của `anatomy.SPEC` + 3 trường góc
đầu của `ReshapeParams`, đếm 24/09) là một hệ warp khác, nó không với tới.

Vì `smooth`/`erase` không tự sinh ra chuyển động, một preset chỉ có hai kiểu này là preset KHÔNG
đổi một pixel nào — `touched()` phải trả False ở đó, nếu không ảnh bị `cv2.remap` một lượt qua
ánh xạ đồng nhất và mềm đi mà chẳng vì cái gì.

=================================================================================================
ĐÓNG BĂNG / RÃ BĂNG (RS-02, 18/09) — và vì sao nó KHÔNG trái §E3
=================================================================================================
§E3 cấm module này TỰ dựng vùng bảo vệ giải phẫu. `freeze` là chuyện khác: NGƯỜI DÙNG tự tay tô
chỗ mình muốn giữ, mặc định rỗng, không có nét canh thì không một dòng nào ở đây chạy (và kết quả
trùng từng bit với trước RS-02). Module vẫn không đọc `Face`, vẫn không biết mắt mũi ở đâu.

Hai kiểu CANH đi theo ĐÚNG THỨ TỰ danh sách, cùng luật với cọ mặt nạ có thứ tự:

    freeze  →  F ← max(F, w)          tô thêm vùng băng
    thaw    →  F ← F·(1 − w)          gỡ băng trong vùng cọ

và mọi nét đứng SAU chúng đi qua cửa `1 − F`: nét cộng bị nhân `1 − F` trước khi vào trường,
`smooth`/`erase` bị nhân `1 − F` vào mặt nạ của chính nó (Photoshop cũng thế: Reconstruct không
đụng vùng Freeze). Nét đứng TRƯỚC giữ nguyên tác dụng, kể cả bên trong vùng băng.

CANH TRÊN VẬN TỐC, KHÔNG TRỘN ẢNH ĐÃ NẮN VỀ ẢNH GỐC. Trộn ảnh (hay trộn phần lệch) qua một mặt
nạ cho ra VIỀN ĐÔI: trong dải chuyển tiếp, pixel lấy mẫu ở `x + (1−F)·d`, và khi `d` chỉ vào
trong vùng băng thì toạ độ lấy mẫu đi LÙI — nội dung vùng băng hiện hai lần. Vận tốc bằng ĐÚNG 0
thì khác: điểm có v = 0 là điểm bất động của dòng chảy, phép tích phân scaling-and-squaring giữ
nó nguyên chỗ (u ← u + u(x+u) với u = 0 vẫn là 0), vật chất bên ngoài không bao giờ tràn qua nó,
và ảnh vẫn chỉ bị lấy mẫu lại MỘT lần.

BA ĐIỀU ĐÃ ĐO VÀ ĐÃ TRẢ GIÁ:

(1) PHẢI CANH TRÊN LƯỚI TÍCH PHÂN, KHÔNG TRÊN LƯỚI THÔ. `reshape.liquify_map` phóng lưới thô lên
    lưới tích phân bằng CUBIC, nhân đó có thuỳ âm −9 %: canh trên lưới thô thì số 0 của lõi băng
    bị hai ô láng giềng «vọt lố» vào — đẩy 75 px ngang một cú bấm băng r = 0.04 đo được 4.17 px
    trôi ngay trong 0.5·r, chỗ lẽ ra phải đứng yên. Nên từ nét `freeze` đầu tiên, trường được
    dựng thẳng ở khổ `integrate_dims` (`cv2.resize` về cùng khổ là phép chép): cùng ca đo ra
    0.00 px. Nét cộng vẫn dựng + ghìm trần trên lưới thô như mọi khi rồi mới được phóng (cũng
    CUBIC) và qua cửa, nên xa vùng băng nó ra y hệt nét không-băng. Riêng MẶT NẠ băng và khoảng
    cách tới lõi thì giữ trên một lưới còn mịn hơn nữa (`GUARD_CELLS`) — để mép tường ở preview
    1600px nằm đúng chỗ nó sẽ nằm ở bản xuất.

(2) CỬA `1 − F` CHƯA ĐỦ — phải có NÓN. Xem khối đo ở `GUARD_SLOPE`: không có nón thì 74/270 ca
    nét một lượt sinh pixel gấp; có nón thì 0/270.

(3) CỌ BĂNG KHÔNG CÓ `Amount`. «Đóng băng một nửa» không giải thích được cho người dùng; vùng đã
    tô là băng trọn (lõi ~0.7–0.8·r, dải mềm phần còn lại — `GUARD_GAIN`). `strength` của nét
    canh bị bỏ qua, kể cả 0.

Chỉ canh LIQUIFY, không canh 71 thanh bóp mặt của `anatomy.SPEC` — tiền lệ `erase` («never the sliders»).
`touched()` không đếm nét canh: preset chỉ có `freeze`/`thaw` không đổi một pixel nào.

=================================================================================================
KHẾ ƯỚC HIỆU NĂNG
=================================================================================================
Measured: `cv2.remap` 0.9 ms at 1600 px, building the field on a coarse 1/16 grid and upscaling 2.1 ms
— while running the WHOLE `pipeline.apply()` chain with it takes 332 ms. So this module returns only
the FIELD; the caller builds the image. `reshape.warp` adds this field to the reshape map so the image
is RESAMPLED ONCE (§A-3 of `docs/BAY-RETOUCH.md`) — two chained `cv2.remap` calls are twice as
soft, measurably and visibly.

GIÁ CỦA VÙNG ĐÓNG BĂNG — ĐO 18/09, NÓI THẲNG. Có nét canh thì trường bỏ lưới thô 1/16 mà sống
trên lưới tích phân 1/8 (bắt buộc, xem điều (1) khối «ĐÓNG BĂNG / RÃ BĂNG»): GẤP BỐN số ô, và
`smooth` chạy ở đó thì bán kính nhoè tính theo ô cũng gấp đôi. `reshape.liquify_map`, min của 3
lượt, cùng công thức có / không một nét `freeze` r = 0.04 ở đầu:

    công thức                                     1067×1600          5464×8192
    đẩy một nét                                  3.8 → 7.1 ms       94 → 93 ms
    [băng, phồng giữ 15 dấu] × 4                    23.1 ms            729 ms
    phồng giữ 200 dấu + 4 nét `smooth`           6.7 → 15.4 ms      97 → 808 ms   ← vách 8×

Vách 8× ấy KHÔNG phải do cái nón: bổ ra ở ca cuối (bản xuất) là 540 ms nằm trong `GaussianBlur`
của 4 nét `smooth` trên lưới gấp bốn, 99 ms cho CẢ 5 lượt `_Guarded._cone`, 3.6 ms cho nét canh.
Muốn rẻ hơn thì phải bỏ chính cái làm `freeze` đúng («đúng 0» ở lõi cần lưới tích phân), nên giá
này được GHI LẠI chứ không được giấu. Preview — thứ người dùng thật sự chờ — vẫn ở 7–23 ms.

Phần nón thì đã rẻ đi bằng cách CẮT KHUNG quét (xem `_Guarded._cone`) — so từng bit với bản quét
cả lưới, 8 công thức × 2 khổ đều TRÙNG, còn `liquify_map` ở bản xuất 5464×8192 đo được:

    băng + đẩy                    116 ms  ←  169 ms        băng chấm nhỏ + đẩy xuyên   86 ← 204 ms
    băng + xoáy ±100               99 ms  ←  151 ms        băng → đẩy → rã → đẩy      146 ← 327 ms
    [băng, phồng giữ 15] × 4      691 ms  ← 1 097 ms       băng to r0.25 + đẩy        126 ← 132 ms
    băng + phồng giữ 200 + 4 mượt 805 ms  ← 1 039 ms       đẩy trước rồi băng + đẩy    89 ← 150 ms
"""
from __future__ import annotations

import dataclasses
import hashlib
from dataclasses import dataclass, field

import cv2
import numpy as np

#: Năm kiểu CỘNG vào trường. Tên khớp một-một với giá trị `mode` mà UI gửi.
#:
#: VÌ SAO `pucker`/`twirl_ccw` LÀ KIỂU RIÊNG chứ không phải "kéo cường độ về âm". Về phép toán
#: chúng đúng là `bloat`/`twirl` đổi dấu, và bản đầu để UI tự hiểu điều đó. Nhưng người dùng
#: nhìn thấy cái gì mới là thứ tính: hộp thoại Warp của GIMP bày ra bảy nút, Photoshop bày sáu,
#: và cả hai đều KHÔNG bắt ai suy ra "co = phồng với số âm". Có tên riêng thì nét lưu trong preset
#: cũng tự khai nó là gì — dòng "3. Co +60" đọc được, còn "3. Phồng −60" thì phải dịch trong đầu.
ADDITIVE_MODES = ("push", "bloat", "pucker", "twirl", "twirl_ccw")

#: Hai kiểu SỬA trường đã có. Không sinh chuyển động — xem khối ghi chú đầu file.
OPERATOR_MODES = ("smooth", "erase")

#: Hai kiểu CANH (RS-02, 18/09): `freeze` tô vùng ĐÓNG BĂNG, `thaw` gỡ nó. Không sinh chuyển động
#: và không sửa trường đã có — chúng chỉ quyết định những nét ĐỨNG SAU mình được chạm vào đâu.
#: Xem khối «ĐÓNG BĂNG / RÃ BĂNG» ở đầu file.
GUARD_MODES = ("freeze", "thaw")

#: Toàn bộ kiểu UI chọn được. Giá trị lạ bị BỎ QUA khi dựng trường (preset bản sau mở được ở
#: bản trước), nên thêm tên mới vào đây là việc an toàn.
MODES = ADDITIVE_MODES + OPERATOR_MODES + GUARD_MODES

#: Dấu gắn liền với TÊN KIỂU. `reverse` của nét nhân thêm một dấu nữa lên trên.
_MODE_SIGN = {"push": 1.0, "bloat": 1.0, "pucker": -1.0, "twirl": 1.0, "twirl_ccw": -1.0}

#: Lưới thô: 1/16 cạnh, đúng cấu hình rẻ nhất trong bảng đo §0.5 (2.1 ms ở 1600px). Sàn 24 ô để
#: ảnh nhỏ vẫn còn đủ chỗ mô tả một nét cọ; trần 320 ô để export 45 MP không dựng lưới 512².
GRID_DIV = 16
GRID_MIN = 24
GRID_MAX = 320

#: Số bước tự-hợp TỐI THIỂU của phép tích phân vận tốc. 6 bước = 64 bước nhỏ. Quét 6/8/10 trên
#: nét mạnh nhất của bản đầu: số pixel gấp không đổi quá 3%, nên 6 là sàn. Xem
#: `reshape._integrate_velocity`.
INTEGRATE_STEPS = 6

#: Trần số bước. 14 = 16 384 bước nhỏ; xa hơn nữa thì sai số cộng dồn của chính phép nội suy
#: tuyến tính lớn hơn cái nó đang sửa.
INTEGRATE_STEPS_MAX = 14

#: BƯỚC NHỎ DÀI TỐI ĐA, đơn vị Ô LƯỚI TÍCH PHÂN.
#:
#: Scaling-and-squaring chính xác khi bước NHỎ NHẤT ngắn so với lưới. Với các thanh trượt bóp mặt
#: (`anatomy.SPEC`: 71 thanh, mỗi thanh một trần `max_disp`; đếm 24/09) thì biên độ có trần giải
#: phẫu nên 6 bước cố định luôn đủ; `Flow` thì cho phép giữ yên chuột và
#: cộng dồn tới hàng trăm pixel, lúc đó bước nhỏ dài tới 1.8 ô và phép hợp ánh xạ sai thấy được.
#: Đo bằng cách so với chính nó ở 14 bước (nét `bloat` r=0.08 strength 100, giữ n nhịp):
#:
#:     n = 5   6 bước cố định lệch 2.9 px   ·  tự tăng → 6 bước, lệch 2.9 px
#:     n = 20  6 bước cố định lệch 19.4 px  ·  tự tăng → 8 bước, lệch 5.3 px
#:     n = 60  6 bước cố định lệch 15.3 px  ·  tự tăng → 9 bước, lệch 3.3 px
#:
#: Giá: +0.7 ms ở nét cực đoan, +0 ms ở nét thường (chúng đã dưới 0.2 ô ngay ở 6 bước nên số bước
#: KHÔNG đổi và kết quả ra đúng từng bit như trước).
#:
#: ĐÂY KHÔNG PHẢI CÁI GIỮ LƯỚI KHỎI TỰ CẮT. Đã thử: 6/8/…/18 bước, và cả tích phân ở CỠ ẢNH thay
#: vì lưới 1/8 — số pixel gấp gần như không đổi. Cái giữ lưới là `MODE_MAX_DISP` bên dưới.
INTEGRATE_MAX_STEP = 0.5

#: TRẦN BIÊN ĐỘ CỦA MỘT NÉT, theo BÁN KÍNH CỌ. Đây là chỗ DUY NHẤT trong module đặt ra một giới
#: hạn, và nó KHÔNG phải "cẩn thận hộ" theo nghĩa §E3 cấm: §E3 cấm dựng vùng bảo vệ GIẢI PHẪU,
#: còn đây là tính KHẢ NGHỊCH — bất biến duy nhất mà khối ghi chú đầu file nói là còn giữ.
#:
#: VÌ SAO PHẢI CÓ, TỪ HÔM NAY. Trước khi có `Flow`, một nét kéo hết cỡ chỉ đạt 0.49–0.60·r (đo
#: trên cả năm kiểu, r từ 0.02 tới 0.25) nên chưa ai tới gần trần. `Flow` nhả dấu theo nhịp đồng
#: hồ, nên giữ chuột nửa giây ở `twirl` 100 là 10 dấu chồng nhau — và lưới tự cắt THẬT.
#:
#: Bảng quét: biên độ lớn nhất còn 0 pixel Jacobian ≤ 0, quét r từ 0.01 tới 0.25 (cọ NHỎ hỏng
#: trước vì nó chỉ rộng vài ô lưới, nên số dưới đây là số của cọ nhỏ nhất):
#:
#:     push        sạch tới 12·r, không tìm được chỗ hỏng   → trần 20·r (thực tế không bao giờ chạm)
#:     bloat       sạch 1.7·r  · bắt đầu gấp quanh 2.2·r    → trần 1.6·r
#:     pucker      sạch 0.60·r · gấp ở 0.65·r               → trần 0.60·r
#:     twirl/ccw   sạch 0.60·r · gấp ở 0.65·r               → trần 0.60·r
#:
#: HAI ĐIỀU PHẢI ĐỌC TỪ BẢNG NÀY.
#: (1) `bloat` chịu gấp ba `pucker` vì nó GIÃN diện tích còn `pucker` NÉN — nén thì det tiến về 0
#:     rồi lật dấu, giãn thì det chỉ lớn dần. Trần bất đối xứng nhìn kỳ, nhưng đó là số đo.
#: (2) Với `twirl`/`pucker`, trần nằm NGAY TRÊN chỗ một nét kéo hết cỡ đã đứng. Nghĩa là ở
#:     `Amount` 100 thì giữ chuột lâu gần như không thêm được gì — và đó là sự thật của công cụ
#:     chứ không phải một lựa chọn: đã thử làm mịn lưới (GRID_DIV 16→8, INTEGRATE_DIV 8→4→2) và
#:     tăng số bước tích phân lên 18; trần chỉ nhích từ 0.78·r lên 1.03·r rồi đứng, trong khi
#:     thời gian dựng trường tăng từ 3.0 ms lên 15.9 ms. Chỗ `Flow` có ích với hai kiểu này là ở
#:     `Amount` THẤP: giữ chuột để bò dần tới đúng mức mình muốn thay vì nhảy một phát.
MODE_MAX_DISP = {"push": 20.0, "bloat": 1.6, "pucker": 0.6, "twirl": 0.6, "twirl_ccw": 0.6}

#: Thang TÍCH PHÂN — 1/8 cạnh, mịn gấp đôi lưới dựng trường.
#:
#: VÌ SAO KHÔNG TÍCH PHÂN NGAY TRÊN LƯỚI 1/16. Ở đó vận tốc lên tới 4.5 Ô LƯỚI mỗi bước, và
#: `_integrate_velocity` lấy mẫu bằng nội suy tuyến tính giữa các ô — sai số phép hợp ánh xạ
#: tăng theo bình phương bước đi. Ở 1/8 thì bước chỉ còn một nửa. Đo được (nét bloat strength
#: 100): thang 1/16 và 1/8 đều 0 pixel gấp, nhưng độ gợn (đạo hàm bậc hai lớn nhất của trường
#: dịch chuyển — chính là "nếp gãy" mà `reshape` tránh khi chọn MLS thay lưới tam giác) giảm từ
#: 0.13 px xuống 0.07 px. Giá phải trả: 1.06 ms → 1.48 ms ở 1600px.
INTEGRATE_DIV = 8

#: Hệ số biên độ của `push`. Chọn sao cho một lần rà thẳng ở strength = 100 dịch khoảng nửa bán
#: kính cọ — số thật đo được ghi trong `engine/tests/test_liquify.py`. Nhỏ hơn thì thanh trượt
#: cụt phần trên; lớn hơn thì nửa dưới thanh không dùng được vì đã quá đà.
PUSH_GAIN = 0.55

#: Hệ số biên độ của `bloat` và `twirl`, theo BÁN KÍNH cọ.
#:
#: KHÔNG PHẢI dịch chuyển tối đa của cả nét — chỉ của MỘT chấm. Một chấm dịch tối đa
#: `STAMP_GAIN · max[u(1−u²)²] = 0.286 · STAMP_GAIN` với u = d/r (đỉnh ở u = 1/√5); nét nhiều
#: chấm cộng dồn. Bản đầu đặt 0.35 và đo ra 0.10·r cho một cú bấm hết cỡ — cọ 80 px nhích 8 px,
#: tức nửa trên thanh trượt vô dụng. 0.90 cho 0.26·r một cú bấm, và ~0.55·r cho một đường rà
#: ngắn — cùng cỡ với `push` hết cỡ. Số fold đo được ở mọi tổ hợp bán kính × strength: 0.
STAMP_GAIN = 0.90

#: `smooth` — bề rộng của phép lọc thấp, theo BÁN KÍNH CỌ.
#:
#: Cái nó phải nuốt là GỢN DỌC NÉT: khi `Spacing` thưa, hai dấu cọ liền nhau không chạm nhau nữa
#: và vệt kéo thành một chuỗi bướu. Đo trên nét đẩy `Spacing` 1.5, `Amount` 100 (độ lệch chuẩn
#: của |v| dọc trục nét — bướu càng cao thì số càng lớn):
#:
#:     chưa mượt     gợn 20.47   biên độ còn 100%
#:     sigma 0.25·r  gợn 12.39 (61%)   biên độ còn 85%
#:     sigma 0.35·r  gợn  7.71 (38%)   biên độ còn 74%
#:     sigma 0.50·r  gợn  3.39 (17%)   biên độ còn 60%   ← chọn
#:     sigma 0.75·r  gợn  2.17 (11%)   biên độ còn 43%
#:     sigma 1.00·r  gợn  2.00 (10%)   biên độ còn 33%
#:
#: Từ 0.75 trở lên gợn gần như không giảm thêm mà biên độ thì tụt tiếp — chỗ đó "làm mượt" đã
#: hoá thành "hoàn tác", và đã có `erase` làm việc hoàn tác rồi. 0.50 là chỗ gấp của đường cong.
#: Ai muốn mượt mạnh hơn thì tăng CỠ CỌ, đúng như GIMP: bề rộng làm mượt chính là bề rộng cọ.
SMOOTH_SIGMA_FRAC = 0.5

#: Sàn cho bề rộng lọc, đơn vị Ô LƯỚI. Dưới ~0.8 ô thì `cv2.GaussianBlur` trả gần đúng đầu vào và
#: thanh trượt câm — cọ nhỏ hơn một ô lưới vẫn phải mượt được.
SMOOTH_SIGMA_MIN_CELLS = 0.8

#: `freeze`/`thaw` — hệ số NÂNG vệt cọ trước khi chặn ở 1, tức LÕI băng rộng bao nhiêu so với
#: vòng cọ người dùng nhìn thấy.
#:
#: Vệt của `_stroke_mask` là Σ(1−(d/r)²)²: một cú BẤM chỉ chạm 1 đúng tại tâm. Dùng nguyên như
#: thế (hệ số 1) thì người dùng tô một đĩa mà chỉ đóng băng được một ĐIỂM — đo bằng cách đẩy 75 px
#: xuyên qua một cú bấm băng r = 0.04: trong 0.5·r vẫn trôi 62.8 px. Nâng 4 lần rồi chặn thì lõi
#: F = 1 phủ tới d ≤ r·√(1−1/√4) = 0.71·r với cú bấm và ~0.8·r với vệt kéo (dấu chồng nhau), dải
#: chuyển tiếp 0.29·r còn lại đi qua smoothstep:
#:
#:     hệ số 1    bấm r=0.04: trôi trong 0.25·r =  9.2 px · trong 0.5·r = 62.8 px
#:     hệ số 4    bấm r=0.04: trôi trong 0.25·r =  0.00   · trong 0.5·r =  0.00   ← chọn
#:     hệ số 16   lõi tới 0.87·r nhưng dải chuyển tiếp còn 0.13·r = 1 ô lưới ở cọ mặc định —
#:                mép băng thành bậc thang; cú bấm băng nhỏ nhất (r = 0.01) để lại 45 pixel
#:                det ≤ 0 (đo khi chưa có nón `GUARD_SLOPE`).
GUARD_GAIN = 4.0

#: Độ dốc κ của NÓN quanh lõi băng: |v| ≤ κ · (khoảng cách tới lõi). Không thứ nguyên (px vận
#: tốc trên px khoảng cách), nên bất biến theo độ phân giải.
#:
#: VÌ SAO NHÂN `1 − F` CHƯA ĐỦ. Vận tốc 0 ở lõi nghĩa là vật chất bị đẩy VÀO tường không bao giờ
#: tới được tường — nó dồn lại theo hàm mũ, tỉ lệ nén = e^(−|∇v|). Với riêng cửa `1 − F` thì
#: |∇v| = |v| / bề_rộng_dải, KHÔNG có trần: đẩy 75 px vào một dải 19 px là nén e^(−6) — dưới độ
#: phân giải của mọi lưới, và `cv2.remap` nhận về pixel gấp. Đo trên ma trận 270 ca (5 kiểu × ±100
#: × r 0.03/0.08/0.15 × đẩy xuyên/men theo/chéo × tường rộng 0.015/0.04/0.08, 1067×1600):
#:
#:     chỉ có cửa 1 − F                 74 / 270 ca có pixel Jacobian < 0, có ca 2 087 px (det −2.7)
#:     + nón κ = 1.5, chân nhọn          12 / 270, có ca 23 px
#:     + nón κ = 1.5, chân bo 0.015       0 / 270
#:     + nón κ = 1.0, chân bo 0.030       0 / 270                                        ← chọn
#:     + nón κ = 2.5, chân bo 0.015       4 / 270
#:
#: Ma trận RỘNG 872 ca (thêm tường chấm r 0.01/0.02/0.05, tường vòng, tường đã rã một phần, chuỗi
#: 9 nét nhiều «kỷ» có cả mượt/tẩy, và nét GIỮ YÊN 3/60 dấu sát tường) ở ba khổ 1067×1600 ·
#: 1600×1067 · 800×1200, với bộ số đã chọn: mọi ca KHÔNG phải «twirl giữ yên» đều 0 pixel.
#:
#: Nón là chặn Lipschitz: trường bị ghìm có độ dốc ≤ κ quanh tường BẤT KỂ biên độ nét VÀ BẤT KỂ
#: BAO NHIÊU NÉT, nên tỉ lệ nén có trần e^(−κ) thay vì không trần. Vế sau là chỗ bản đầu (18/09)
#: hụt: nón đo trên riêng «kỷ» đang mở, nên n nét canh xen n nét nắn vào cùng một tường cho tổng
#: tới n·κ·d — 2 / 2 765 / 23 692 pixel gấp ở n = 3 / 5 / 8, trong khi cùng chừng ấy nét nắn với
#: MỘT nét canh ra 0. Nay nón đo trên TỔNG và phần được miễn tách hẳn ra ngăn riêng
#: (`_Guarded`, ngăn «nhả»); `test_liquify_freeze.test_freeze_no_folds` giữ đúng ba con số ấy.
#: Cái giá: sát tường thì nét bị hãm — ở cách lõi 48 px
#: (1600px) còn đẩy được tối đa 24 px, cách 100 px được 76 px. Đó là vật lý chứ không phải rào
#: giải phẫu (§E3): không thể dời 75 px vật chất vào một khe 20 px mà không ép nó thành 0.
#:
#: GIỚI HẠN ĐÃ BIẾT, ĐO ĐƯỢC, CHƯA CHỮA: nét `twirl` GIỮ YÊN tới TRẦN biên độ (≥ 3 dấu ở Amount
#: 100 — trần 0.60·r vốn đặt sát ngưỡng gấp 0.65·r) nằm trong ~1·r quanh tường còn để lại 1–4
#: pixel det < 0 trên 1.7 MP, ở 8 / 14 / 4 trong 872 ca của ba khổ trên. Quét κ 0.5 → 1.5 và chân
#: 0.015 → 0.06 thì số ca KHÔNG đơn điệu (κ 0.5 · chân 0.015 sạch cả ba khổ, κ 0.5 · chân 0.03 lại
#: còn 2 ca) — hiện tượng sát ngưỡng, không phải thứ chỉnh số mà hết, và κ 0.5 hãm mọi nét gần
#: tường gấp đôi để đổi lấy nó. (Ma trận 872 ca ấy chạy TRƯỚC lần chữa nhiều-kỷ và không có ca
#: nào đặt nét canh thứ hai trước một nét nắn — đó đúng là lỗ nó bỏ sót, nay do bài
#: «n nét băng xen n nét nắn» canh.) Ánh xạ trên LƯỚI TÍCH PHÂN ở các ca đó vẫn sạch (det min
#: 0.31): pixel gấp sinh ra ở mối nối các mảnh song tuyến khi `reshape.liquify_map` phóng phần
#: lệch lên cỡ ảnh. Mọi nét MỘT LƯỢT ở ±100 và mọi nét giữ yên `bloat`/`pucker` đều 0 pixel.
#:
#: HỌ THỨ HAI CỦA CÙNG GIỚI HẠN ẤY, đo 18/09 khi dựng bài «vòng băng → nắn → rã → nắn»: công thức
#: nào DỒN vật chất vào một cái lỗ có băng vây quanh (ở đây 8 nét `bloat` Amount 100 vào một lỗ rã
#: r = 0.06 giữa một vệt băng) thì nón nén dòng chảy tới det = +5e-5 trên lưới tích phân — tức
#: gần đúng 0, và gần đúng 0 là KẾT QUẢ ĐÚNG (xem đoạn «đó là vật lý chứ không phải rào giải
#: phẫu» ở trên). Ngay tại đó phép phóng song tuyến lật dấu vài ô:
#:
#:     1.7 MP   32 pixel ( 18.7 px/MP)      6.8 MP    318 pixel ( 46.6 px/MP)
#:    44.8 MP   11 028 pixel (246 px/MP)    det min  −0.002 … −0.005 ở cả ba khổ
#:
#: Lưới tích phân của chính ba ca ấy SẠCH tuyệt đối (0 ô). Nên đừng đọc con số pixel ở cỡ ảnh
#: thành «lưới tự cắt»: bản chưa chữa nhiều-kỷ ở ĐÚNG công thức này ra det min −34.08 và lưới
#: tích phân đã có 435 ô gấp — hai thứ khác nhau bốn bậc độ lớn. `test_freeze_no_folds` vì thế
#: chốt lưới tích phân bằng «sạch tuyệt đối» và ánh xạ cỡ ảnh bằng «det min > −0.01».
GUARD_SLOPE = 1.0

#: Bề rộng CHÂN NÓN bo tròn, theo CẠNH DÀI (0.03 = 48 px ở 1600px = 6 ô lưới tích phân).
#:
#: Nón nhọn `κ·d` có đạo hàm nhảy bậc ngay tại mép lõi; trên lưới 8 px cái bậc đó cộng với độ
#: trượt của `twirl` là đủ lật dấu 1–3 pixel (bảng trên, dòng «chân nhọn»). Bo chân bằng
#: κ·d²/(2·d0) cho d < d0 thì trường rời lõi với đạo hàm 0. Theo CẠNH DÀI chứ không theo ô lưới:
#: ô lưới tích phân là 8 px ở MỌI khổ, nên đo theo ô thì preview 1600px và bản xuất 8192px hãm
#: nét ở hai khoảng cách khác nhau — mất đúng cái bất biến mà cả module này dựng lên để giữ.
GUARD_TOE = 0.03

#: Số ô TỐI THIỂU theo cạnh dài của LƯỚI BĂNG — lưới giữ mặt nạ `freeze`/`thaw` và khoảng cách
#: tới lõi, mịn hơn lưới tích phân một số NGUYÊN lần.
#:
#: VÌ SAO KHÔNG DÙNG LUÔN LƯỚI TÍCH PHÂN. Ô lưới tích phân là 8 px ở MỌI khổ: 200 ô ở preview
#: 1600px nhưng 1 024 ô ở bản xuất 8192px. Mép lõi băng vì thế bị lượng tử hoá 0.5 % cạnh dài ở
#: preview và 0.1 % ở bản xuất — mà ngay dưới tường là chỗ biến dạng dốc nhất (vật chất dồn lại),
#: nên lệch mép tường bao nhiêu pixel thì biến dạng ở đó lệch gần bấy nhiêu. Đo: băng một vệt
#: ngang mắt rồi đẩy 93 px vào nó, so trường biến dạng khổ 3201×4800 với khổ 1067×1600 (đơn vị
#: px của khổ 1600; KHÔNG băng thì hai khổ vốn lệch nhau tối đa 1.14 px):
#:
#:     lưới băng 200 ô (= lưới tích phân)   lệch tối đa 8.97 px · 10 743 px lệch quá 1.6 px
#:     lưới băng 400 ô                                 3.40 px ·  1 569 px
#:     lưới băng 800 ô                                 1.92 px ·     47 px    ← chọn
#:     lưới băng 1600 ô                                1.95 px ·     68 px    (hết lợi, đắt gấp đôi)
#:
#: Giá ở preview 1600px: cả `reshape.liquify_map` từ 6.4 ms lên 7.8 ms. Bản xuất ≥ 6400px đã có
#: sẵn ≥ 800 ô nên hệ số là 1 — không tốn thêm gì.
GUARD_CELLS = 800

#: Mật độ dấu cọ mặc định, theo bán kính. Đây là con số `SpotOverlay.STAMP_SPACING` đã chạy từ
#: đầu; giữ nguyên làm mặc định để mọi nét cũ dựng lại y hệt.
SPACING_DEFAULT = 0.45

#: Nhịp nhả dấu khi giữ yên chuột, mặc định. 0 = không tích luỹ theo thời gian.
FLOW_DEFAULT = 50.0


@dataclass
class LiquifyStroke:
    """
    MỘT nét kéo. Là dataclass chứ không phải danh sách phẳng vì `C3` đòi sửa/xoá RIÊNG một nét —
    muốn trỏ tay vào một nét thì nét phải là một đối tượng có danh tính, không phải một khúc
    trong mảng số. (`params._item_dataclass` đọc được `list[LiquifyStroke]`; `list[float]` lồng
    nhau thì không.)
    """
    #: Một tên trong `MODES`. Giá trị lạ bị BỎ QUA khi dựng trường, không ném — preset của
    #: bản sau mở được ở bản trước.
    mode: str = "push"
    #: Bán kính cọ theo tỉ lệ CẠNH DÀI ảnh (quy ước `background.spots`).
    radius: float = 0.05
    #: Biên độ. UI mới chỉ phát 0..100 (hướng đã nằm trong TÊN KIỂU và trong `reverse`), nhưng
    #: engine vẫn đọc được số ÂM: nét cũ lưu `bloat −70` phải mở ra đúng là co, không được im lặng
    #: đổi nghĩa. Với `smooth`/`erase` thì chỉ độ lớn có nghĩa — dấu bị bỏ.
    strength: float = 50.0
    #: Tắt một nét mà KHÔNG xoá nó — đường lui rẻ nhất cho "thử bỏ nét này xem sao".
    enabled: bool = True
    #: Danh sách PHẲNG [x0,y0, x1,y1, …] tỉ lệ 0..1 của cạnh tương ứng. Phẳng vì preset là JSON
    #: phải đọc được bằng mắt và diff được bằng git — cùng lý do với `background.spots`.
    points: list[float] = field(default_factory=list)
    #: Công tắc ĐẢO CHIỀU của nét. Nhân thêm −1 lên dấu của kiểu: `push` đẩy ngược hướng kéo,
    #: `bloat` thành co, `twirl` đổi chiều. Không có nghĩa với `smooth`/`erase`.
    reverse: bool = False
    #: Khoảng cách hai dấu cọ liên tiếp, theo bán kính. ENGINE KHÔNG ĐỌC — nó đã nằm sẵn trong
    #: mật độ của `points`. Lưu để danh sách nét hiện lại đúng thông số và để sửa nét được sau
    #: này; bỏ trường này đi thì nét mở lại từ preset không nói được nó được vẽ dày hay thưa.
    spacing: float = SPACING_DEFAULT
    #: Nhịp nhả dấu khi giữ yên chuột. ENGINE KHÔNG ĐỌC — cùng lý do với `spacing`: hiệu quả của
    #: nó đã hoá thân thành những chấm trùng toạ độ trong `points`.
    flow: float = FLOW_DEFAULT


@dataclass
class LiquifyParams:
    """Nhóm tham số Liquify. Nằm CẠNH `reshape` trong cây params, không nằm trong nó: hai hệ
    warp độc lập, và trộn chung thì không nói được nét nào là do thanh trượt sinh ra."""
    strokes: list[LiquifyStroke] = field(default_factory=list)


def touched(p: LiquifyParams | None) -> bool:
    """
    Có nét nào thật sự sẽ đổi pixel không. Rẻ — `pipeline` gọi mỗi khung.

    CHỈ ĐẾM KIỂU CỘNG. `smooth` và `erase` sửa một trường đã có; không có gì đứng trước thì
    chúng sửa số 0 ra số 0. Trả True ở đó là bắt `pipeline` chạy một lượt `cv2.remap` qua ánh xạ
    đồng nhất — ảnh không đổi hình nhưng MỀM ĐI một chút, và mềm đi vì một nét không làm gì là
    thứ không giải thích nổi cho người dùng.
    """
    if p is None or not p.strokes:
        return False
    for s in p.strokes:
        if not getattr(s, "enabled", True):
            continue
        if str(getattr(s, "mode", "push") or "push") not in ADDITIVE_MODES:
            continue
        if float(getattr(s, "strength", 0.0) or 0.0) == 0.0:
            continue
        if float(getattr(s, "radius", 0.0) or 0.0) <= 0.0:
            continue
        pts = getattr(s, "points", None) or []
        if len(pts) >= 2:
            return True
    return False


def signature(p: LiquifyParams | None) -> tuple:
    """Chữ ký NỘI DUNG để làm khoá cache. `id()` không dùng được — địa chỉ vừa thu hồi được cấp
    lại, đúng bài học đã ghi ở `reshape._face_sig`."""
    if p is None:
        return ()
    return tuple(dataclasses.astuple(s) for s in p.strokes)


# --------------------------------------------------------------------------------------
# Trường vận tốc
# --------------------------------------------------------------------------------------
#
# MỘT Ô NHỚ, không phải dict lớn dần — chép nguyên lý của `reshape._DISP_MEMO`. Mỗi mục là hai
# mảng float32 cỡ LƯỚI THÔ (1/16 cạnh), tức 100×66 ở 1600px = 52 KB, chứ không phải cỡ ảnh.
# Giữ nhiều mục vẫn vô nghĩa: người dùng kéo một nét rồi kéo tiếp thanh màu, và đúng một khoá
# được hỏi đi hỏi lại.
_FIELD_MEMO: dict = {}


def grid_dims(shape: tuple[int, int]) -> tuple[int, int]:
    """Khổ lưới thô cho một khổ ảnh. Công khai vì người tích phân trường (`reshape`) cần đúng
    con số này để đổi đơn vị pixel ↔ ô lưới."""
    h, w = int(shape[0]), int(shape[1])
    gh = int(np.clip(round(h / GRID_DIV), GRID_MIN, GRID_MAX))
    gw = int(np.clip(round(w / GRID_DIV), GRID_MIN, GRID_MAX))
    return gh, gw


def integrate_dims(shape: tuple[int, int]) -> tuple[int, int]:
    """
    Khổ LƯỚI TÍCH PHÂN (1/`INTEGRATE_DIV` cạnh) — đúng hai dòng `ih`/`iw` của
    `reshape.liquify_map`. Trường có vùng đóng băng được dựng THẲNG ở khổ này: `cv2.resize` về
    cùng khổ là một phép chép, nên số 0 của vùng băng tới tay phép tích phân còn nguyên là số 0.
    Nếu hai nơi lệch nhau thì không hỏng hình — chỉ mất tính «đúng 0» ở mép lõi băng, và
    `test_liquify_freeze` đỏ ngay ở mục «lõi băng lệch đúng 0».
    """
    h, w = int(shape[0]), int(shape[1])
    return max(8, round(h / INTEGRATE_DIV)), max(8, round(w / INTEGRATE_DIV))


def _stamp_points(stroke: LiquifyStroke, w: int, h: int) -> np.ndarray:
    """Chấm của một nét, đổi ra PIXEL toàn khung. Trả mảng (n, 2) float32."""
    pts = np.asarray(stroke.points or [], np.float32)
    n = pts.size // 2
    if n <= 0:
        return np.zeros((0, 2), np.float32)
    pts = pts[: n * 2].reshape(n, 2)
    out = np.empty((n, 2), np.float32)
    out[:, 0] = np.clip(pts[:, 0], 0.0, 1.0) * w
    out[:, 1] = np.clip(pts[:, 1], 0.0, 1.0) * h
    return out


def _window(cx: float, cy: float, rp: float, gh: int, gw: int, h: int, w: int,
            colx: np.ndarray, rowy: np.ndarray):
    """
    Hộp ô lưới mà một dấu cọ chạm tới, kèm hình suy giảm của nó. None nếu dấu nằm ngoài khung.

    Trả `(r0, r1, c0, c1, ox, oy, fall)` — `ox`/`oy` là khoảng cách CÓ DẤU từ tâm dấu tới từng
    cột/hàng lưới, đơn vị pixel; `fall` là mặt nạ mềm 0..1 cùng khổ với hộp.
    """
    c0 = max(0, int(np.floor((cx - rp + 0.5) * gw / w - 0.5)))
    c1 = min(gw - 1, int(np.ceil((cx + rp + 0.5) * gw / w - 0.5)))
    r0 = max(0, int(np.floor((cy - rp + 0.5) * gh / h - 0.5)))
    r1 = min(gh - 1, int(np.ceil((cy + rp + 0.5) * gh / h - 0.5)))
    if c1 < c0 or r1 < r0:
        return None
    ox = colx[c0:c1 + 1] - cx
    oy = rowy[r0:r1 + 1] - cy
    d2 = (oy * oy)[:, None] + (ox * ox)[None, :]
    # Suy giảm (1 − (d/r)²)² — bằng 0 VÀ có đạo hàm 0 ở mép cọ, nên vệt kéo không để lại một
    # vòng tròn sắc cạnh. Đĩa cứng thì mắt bắt đúng cái vòng đó trước khi kịp nhìn hiệu ứng, y
    # như bài học `blemish.remove` đã ghi.
    fall = np.clip(1.0 - d2 / (rp * rp), 0.0, 1.0).astype(np.float32)
    fall *= fall
    return r0, r1, c0, c1, ox, oy, fall


def _stroke_mask(pts: np.ndarray, rp: float, amount: float, gh: int, gw: int, h: int, w: int,
                 colx: np.ndarray, rowy: np.ndarray) -> np.ndarray:
    """
    Mặt nạ 0..1 của MỘT nét `smooth`/`erase` — "chỗ này bị sửa mạnh bao nhiêu".

    HAI TẦNG, VÀ ĐÓ LÀ CHỖ `Amount` KHÁC `Flow`:

        phủ  = chặn-1( Σ suy_giảm )      ← đi qua bao nhiêu lần thì phủ kín tới đâu
        mặt nạ = Amount · phủ            ← Amount là TRẦN, không phải tốc độ

    Bản đầu nhân `Amount` vào TRƯỚC khi chặn ở 1. Đo ra vô nghĩa: một vệt kéo có ~25 dấu chồng
    nhau nên tổng vượt 1 kể cả ở Amount 10, và nét tẩy ở Amount 50 cho kết quả lệch dưới 1% so
    với Amount 100 — cả thanh trượt chỉ còn hai nấc "có" và "không". Nhân SAU thì Amount 50 tẩy
    đúng một nửa dù rà bao nhiêu lượt, còn số lượt rà (và `Flow`) lo việc phủ KÍN vùng cọ.

    CỘNG RỒI CHẶN, KHÔNG LẤY MAX. Cộng thì chồng nhiều dấu vẫn liên tục nên biên vùng tẩy mềm;
    lấy max để lại một đường gờ ở chỗ hai dấu bằng nhau, và ở đây gờ nằm thẳng trên ảnh chứ
    không bị phép tích phân nuốt (đây là mặt nạ TRỘN, không phải vận tốc).
    """
    cover = np.zeros((gh, gw), np.float32)
    for i in range(len(pts)):
        win = _window(float(pts[i, 0]), float(pts[i, 1]), rp, gh, gw, h, w, colx, rowy)
        if win is None:
            continue
        r0, r1, c0, c1, _ox, _oy, fall = win
        cover[r0:r1 + 1, c0:c1 + 1] += fall
    np.clip(cover, 0.0, 1.0, out=cover)
    cover *= np.float32(amount)
    return cover


def _guard_mask(pts: np.ndarray, rp: float, gh: int, gw: int, h: int, w: int,
                colx: np.ndarray, rowy: np.ndarray) -> np.ndarray:
    """
    Mặt nạ 0..1 của MỘT nét `freeze`/`thaw` — XEM KHỐI ĐO Ở `GUARD_GAIN`.

    Cùng vệt cọ với `_stroke_mask` (cộng-rồi-chặn-1, nên chồng nhiều dấu vẫn liên tục), nhưng
    KHÔNG có `Amount`: đóng băng «một nửa» là thứ không giải thích được cho người dùng — vùng đã
    tô hoặc đứng yên hoặc không. Thay vào đó vệt được NÂNG `GUARD_GAIN` lần trước khi chặn, để
    lõi bằng 1 phủ gần hết vòng cọ, rồi đi qua smoothstep để hai đầu dải chuyển tiếp có đạo hàm 0
    (trường `v·(1−F)` không gãy góc ở mép lõi).
    """
    cover = _stroke_mask(pts, rp, GUARD_GAIN, gh, gw, h, w, colx, rowy)
    np.clip(cover, 0.0, 1.0, out=cover)
    return cover * cover * (np.float32(3.0) - np.float32(2.0) * cover)


class _Guarded:
    """
    Trường vận tốc KHI ĐÃ CÓ VÙNG ĐÓNG BĂNG — sống trên LƯỚI TÍCH PHÂN, chia BA ngăn:

        nhả  (`px`,`py`)  trường có TRƯỚC nét băng ĐẦU TIÊN — được miễn nón vĩnh viễn
        nền  (`bx`,`by`)  mọi kỷ đã đóng — nón VẪN ghìm, cùng với «nay»
        nay  (`cx`,`cy`)  các nét cộng của «kỷ» hiện tại, đã qua cửa `1 − frozen`

    Mỗi nét `freeze`/`thaw` mở một kỷ mới: «nay» dồn vào «nền» rồi về 0.

    VÌ SAO PHẢI CÓ NGĂN «NHẢ» RIÊNG — LỖI 18/09, ĐÃ ĐO. Luật thứ tự nói nét đứng TRƯỚC một nét
    canh giữ nguyên tác dụng kể cả bên trong vùng băng, nên phần ấy phải được miễn nón. Bản đầu
    làm điều đó bằng cách để nguyên «nền» (nón chỉ ghìm `cx`) — nhưng «nền» cũng là chỗ các kỷ
    ĐÃ QUA đổ vào, nên nét canh thứ HAI lại miễn luôn cho những nét vẽ SAU tường. Mỗi kỷ riêng lẻ
    đúng `|v| ≤ κ·d`, TỔNG của n kỷ thì tới `n·κ·d`: tô lại đúng cái vệt băng ấy n lần rồi mỗi lần
    kéo một nét `bloat` r = 0.10 Amount 100 (giá trị UI thường) đo ở 1067×1600 ra

        n = 1, 2     0 pixel det < 0        n = 5    2 765 pixel · det min −5.92
        n = 3        2 pixel                n = 8   23 692 pixel · det min −33.95

    trong khi CÙNG 5 hay 8 nét `bloat` ấy với MỘT nét băng ở đầu ra 0 pixel (det min 0.0064).

    CHỮA: nón đo trên TỔNG `bx + cx` và ghìm CẢ HAI ngăn. Ngăn «nhả» chỉ nhận ĐÚNG MỘT thứ —
    trường có trước nét `freeze` ĐẦU TIÊN — và nhận đúng một lần, ở `open()`.

    ĐƯỜNG GIỮA ĐÃ THỬ VÀ ĐÃ BỎ: «mỗi nét canh nhả ra phần mà tường MỚI lấy mất» (để nét vẽ giữa
    hai nét canh cũng được miễn). Nghe đúng luật thứ tự hơn, nhưng ngăn «nhả» khi ấy phình theo
    số lần rã-rồi-băng-lại và chẳng ai ghìm nó: vòng [băng → nắn → rã một lỗ → nắn] × 4 — người
    dùng rã một chỗ, sửa, rồi đóng lại, việc rất thường — đo được 2 764 pixel det < 0 (det min
    −0.43). Nên cái miễn dừng ở ranh giới «trước MỌI vùng băng»: nét vẽ giữa hai nét canh vẫn bị
    tường ĐANG CÓ ghìm khi nét sau nó được dựng. Đổi lại, tổng trường luôn là «một trường nắn
    thường + một phần đã bị ghìm Lipschitz», tức không gấp — và không gấp là thứ người dùng không
    tự chữa được, còn cái kia thì chỉ cần vẽ lại nét.
    """

    def __init__(self, h: int, w: int) -> None:
        self.ih, self.iw = integrate_dims((h, w))
        self.colx = ((np.arange(self.iw, dtype=np.float32) + 0.5) * w / self.iw - 0.5)
        self.rowy = ((np.arange(self.ih, dtype=np.float32) + 0.5) * h / self.ih - 0.5)
        self.cell = w / float(self.iw)
        self.long_edge = float(max(w, h))
        # LƯỚI BĂNG mịn hơn lưới tích phân `ss` lần — xem khối đo ở `GUARD_CELLS`. `mask` là sự
        # thật của vùng băng; `frozen` (khổ lưới tích phân) và `wall` chỉ là hai bản suy ra từ nó.
        self.ss = max(1, int(np.ceil(GUARD_CELLS / float(max(self.ih, self.iw)))))
        self.gh, self.gw = self.ih * self.ss, self.iw * self.ss
        self.gcolx = ((np.arange(self.gw, dtype=np.float32) + 0.5) * w / self.gw - 0.5)
        self.growy = ((np.arange(self.gh, dtype=np.float32) + 0.5) * h / self.gh - 0.5)
        self.mask = np.zeros((self.gh, self.gw), np.float32)
        self.frozen = np.zeros((self.ih, self.iw), np.float32)
        self.wall: np.ndarray | None = None
        self.px = self.py = self.bx = self.by = self.cx = self.cy = None
        self.spilled = False        # ngăn «nhả» có nội dung không (có nét nào trước nét băng đầu)

    def _up(self, a: np.ndarray) -> np.ndarray:
        # CUBIC — chính phép `reshape.liquify_map` làm với lưới thô. Nên nét đứng TRƯỚC vùng
        # băng ra đúng từng bit như khi chưa có nét canh nào, và nét đứng sau mà ở XA vùng băng
        # chỉ lệch cỡ sai số làm tròn float32.
        return cv2.resize(a, (self.iw, self.ih), interpolation=cv2.INTER_CUBIC)

    def open(self, vx: np.ndarray, vy: np.ndarray) -> None:
        """
        Chuyển lưới, ĐÚNG MỘT LẦN, ở nét `freeze` đầu tiên.

        Trường thô đang có — tức mọi nét vẽ TRƯỚC khi có vùng băng nào — đi thẳng vào ngăn «nhả»:
        nó được miễn nón vĩnh viễn, đó là luật thứ tự. `vx`/`vy` về 0 để làm ô gom cho các kỷ sau.
        """
        self.px, self.py = self._up(vx), self._up(vy)
        self.spilled = bool(self.px.any() or self.py.any())
        self.bx = np.zeros_like(self.px)
        self.by = np.zeros_like(self.py)
        self.cx = np.zeros_like(self.px)
        self.cy = np.zeros_like(self.py)
        vx.fill(0.0)
        vy.fill(0.0)

    def pour(self, vx: np.ndarray, vy: np.ndarray) -> None:
        """Đổ ô gom (lưới thô) vào ngăn «nay», qua cửa `1 − frozen` rồi qua nón."""
        keep = 1.0 - self.frozen
        self.cx += self._up(vx) * keep
        self.cy += self._up(vy) * keep
        vx.fill(0.0)
        vy.fill(0.0)
        self._cone()

    def repaint(self, mode: str, g: np.ndarray) -> None:
        """Một nét `freeze`/`thaw`: đóng kỷ cũ rồi mới đổi vùng băng."""
        self.bx += self.cx
        self.by += self.cy
        self.cx.fill(0.0)
        self.cy.fill(0.0)
        if mode == "freeze":
            np.maximum(self.mask, g, out=self.mask)             # F ← max(F, w)
        else:
            self.mask *= (1.0 - g)                             # F ← F·(1 − w)
        # Hai bản suy ra. `INTER_AREA` với tỉ lệ nguyên là TRUNG BÌNH đúng `ss×ss` ô con: ô lưới
        # tích phân chỉ bằng 1 khi MỌI ô con của nó là lõi, và khoảng cách trung bình của nó khi
        # ấy bằng đúng 0 — hai định nghĩa «lõi» không thể lệch nhau.
        size = (self.iw, self.ih)
        self.frozen = self.mask if self.ss == 1 else cv2.resize(self.mask, size,
                                                               interpolation=cv2.INTER_AREA)
        core = self.mask >= _CORE
        self.wall = None
        if core.any():
            # CHÂN NÓN BO TRÒN: sát lõi thì trần là κ·d²/(2·d0) (đạo hàm 0 tại lõi), từ d0 trở ra
            # mới là đường thẳng κ·(d − d0/2). Cả hai đoạn đều dốc ≤ κ.
            d = cv2.distanceTransform((~core).astype(np.uint8), cv2.DIST_L2,
                                      cv2.DIST_MASK_PRECISE) * np.float32(self.cell / self.ss)
            d0 = np.float32(GUARD_TOE * self.long_edge)
            lim = (np.where(d < d0, d * d / (2.0 * d0), d - 0.5 * d0)
                   * np.float32(GUARD_SLOPE)).astype(np.float32)
            self.wall = lim if self.ss == 1 else cv2.resize(lim, size,
                                                            interpolation=cv2.INTER_AREA)

    def operate(self, mode: str, wgt: np.ndarray, rp: float) -> None:
        """`erase`/`smooth` — cả hai TUYẾN TÍNH theo trường nên chạy riêng từng ngăn là đúng."""
        wgt *= (1.0 - self.frozen)
        if not wgt.any():
            return
        # Ngăn «nhả» rỗng khi nét `freeze` là nét ĐẦU của công thức — trường hợp thường nhất. Lúc
        # ấy bỏ hẳn nó ra khỏi vòng: `smooth` ở bản xuất là một `GaussianBlur` bán kính lớn trên
        # 0.7 MP cho MỖI mảng, thêm hai mảng số 0 là thêm 50 % giá để nhân 0 với 0.
        bins = (self.bx, self.by, self.cx, self.cy)
        if self.spilled:
            bins = (self.px, self.py) + bins
        if mode == "erase":
            for a in bins:
                a *= (1.0 - wgt)
            return
        sigma = max(SMOOTH_SIGMA_MIN_CELLS, rp * SMOOTH_SIGMA_FRAC / self.cell)
        for a in bins:
            a += wgt * (cv2.GaussianBlur(a, (0, 0), sigma, borderType=cv2.BORDER_REPLICATE) - a)
        self._cone()                                          # lọc thấp có thể tràn qua nón

    def _cone(self) -> None:
        """
        NÓN LIPSCHITZ quanh vùng băng — xem khối đo ở `GUARD_SLOPE`.

            s'(x) = min( s(x),  min_{y ∈ vùng có F>0} [ s'(y) + κ·|x − y| ] )      s = |v|

        Với lõi băng (s = 0) thì đây là `|v| ≤ κ · khoảng_cách_tới_lõi`. Chỉ HẠ ĐỘ LỚN, không đổi
        hướng, và chỉ lan ra từ những ô có F > 0 — nét ở xa vùng băng không bị đụng một bit.
        Dựng bằng lan truyền chamfer 8 hướng (`cv2.erode` + bước), dừng khi hết đổi.

        ĐO TRÊN TỔNG `nền + nay`, KHÔNG PHẢI RIÊNG «NAY». Ghìm từng kỷ một thì n kỷ cộng lại vẫn
        tới `n·κ·d` — số đo ở docstring lớp. Thứ duy nhất được miễn nằm ở ngăn «nhả» và không bao
        giờ đi qua đây.
        """
        zone = self.frozen > 0.0
        if not zone.any():
            return
        s = np.hypot(self.bx + self.cx, self.by + self.cy)
        top = float(s.max())
        if top <= 0.0:
            return
        step = np.float32(GUARD_SLOPE * self.cell)
        # Số vòng lan: xa vùng băng quá `top/κ` thì `t` đã vượt mọi `s`, không ô nào bị ghìm nữa.
        # Cận thứ hai là đường chéo lưới — lan chamfer 8 hướng đi hết lưới trong `max(ih, iw)`
        # vòng, quá số ấy là quay không tải. Cận này chỉ là CHẶN AN TOÀN: với biên độ nét thật nó
        # chưa bao giờ trói (bản xuất 8192px đo được 63 vòng, cận là 1 026).
        n_it = min(int(top / float(step)) + 2, max(self.ih, self.iw) + 2)
        # CHỈ QUÉT KHUNG QUANH VÙNG BĂNG — phép ĐỒNG NHẤT, không phải xấp xỉ. Ngoài khung không ô
        # nào có thể bị ghìm, vì hai đường ghìm đều với không tới: lan chamfer đi nhiều nhất
        # `n_it` ô, còn trần tĩnh `wall = κ·(d − d0/2)` ở khoảng cách ấy đã lớn hơn `top` (lề cộng
        # thêm nửa CHÂN NÓN chính là để trừ số hạng `d0/2`). `crop_equiv` so từng bit 8 công thức
        # × 2 khổ với bản quét cả lưới.
        #
        # ĐỪNG TƯỞNG ĐÂY LÀ THUỐC CHO CÁI VÁCH GIÁ Ở BẢN XUẤT. Đo 18/09: cả 5 lượt `_cone` của
        # công thức đắt nhất chỉ chiếm 99 ms / 808 ms — 540 ms nằm ở `GaussianBlur` của `smooth`
        # trên lưới gấp bốn. Cắt khung làm `_cone` rẻ đi, không làm cái vách biến mất; xem khối
        # «KHẾ ƯỚC HIỆU NĂNG» để biết vách ấy đến từ đâu và vì sao nó được giữ.
        pad = n_it + int(np.ceil(GUARD_TOE * self.long_edge / (2.0 * self.cell))) + 1
        rows, cols = zone.any(1), zone.any(0)
        r0 = max(0, int(np.argmax(rows)) - pad)
        r1 = min(self.ih, self.ih - int(np.argmax(rows[::-1])) + pad)
        c0 = max(0, int(np.argmax(cols)) - pad)
        c1 = min(self.iw, self.iw - int(np.argmax(cols[::-1])) + pad)
        box = (slice(r0, r1), slice(c0, c1))
        s = s[box]
        lim = s if self.wall is None else np.minimum(s, self.wall[box])
        diag = np.float32(step * np.sqrt(2.0))
        t = np.where(zone[box], lim, np.float32(3.0e38)).astype(np.float32)
        for _ in range(n_it):
            nt = np.minimum(t, np.minimum(cv2.erode(t, _CROSS) + step, cv2.erode(t, _RECT) + diag))
            if np.array_equal(nt, t):
                break
            t = nt
        t = np.minimum(t, lim)
        over = s > t
        if not over.any():
            return
        k = np.ones_like(s)
        k[over] = t[over] / s[over]
        for a in (self.bx, self.by, self.cx, self.cy):
            a[box] *= k

    def total(self) -> tuple[np.ndarray, np.ndarray]:
        return self.px + self.bx + self.cx, self.py + self.by + self.cy


#: Ngưỡng coi một ô là LÕI băng — nón ép vận tốc ở đó về ĐÚNG 0. Thấp hơn 1.0 một chút để phần
#: dư cỡ 1e-4 sát mép lõi (nơi `1 − F` còn để lọt 0.01 px) cũng thuộc lõi, thay vì thành một vành
#: «gần như đứng yên» mà phép đo «lệch đúng 0» không giải thích được.
_CORE = np.float32(1.0 - 1e-4)
_CROSS = cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3))
_RECT = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))


def _cap_amplitude(sx: np.ndarray, sy: np.ndarray, cap: float) -> None:
    """
    Ghìm biên độ ĐỈNH của MỘT nét xuống `cap` pixel, tại chỗ.

    MỘT HỆ SỐ CHUNG CHO CẢ NÉT, KHÔNG PHẢI GHÌM TỪNG Ô. Đây là chỗ đã thử sai và có số: bản đầu
    ghìm theo từng ô (ô nào `|v|` quá trần thì ép riêng ô đó xuống) và kết quả TỆ HƠN — nét
    `bloat` r=0.08 vốn còn sạch tới 2.61·r thì sau khi ghìm-từng-ô lại gấp 1 281 pixel ngay ở
    1.99·r. Lý do: ghìm từng ô bẹp đỉnh trường thành một cao nguyên và dồn toàn bộ độ giãn vào
    cái vành quanh cao nguyên đó. Nhân cả nét với MỘT hệ số thì hình dạng trường không đổi một
    chút nào, chỉ nhỏ đi đều — nên ngưỡng gấp đo được ở `MODE_MAX_DISP` vẫn đúng nguyên.

    VÀ VÌ THẾ TRẦN Ở ĐÂY LÀ TRẦN CỨNG, KHÔNG BO GÓC. Bo góc (kiểu tanh) là để tránh gờ trong
    KHÔNG GIAN — mà ở đây không có gờ nào trong không gian cả, hệ số là một con số cho cả nét.
    Cái "góc" duy nhất nằm trên đường *giữ chuột lâu → mạnh thêm*, và nó hiện ra đúng như nó là:
    hiệu ứng lớn dần rồi ĐỨNG LẠI. Đổi lại được một thứ đáng giá hơn nhiều: mọi nét dưới trần
    (tức mọi nét đã lưu từ trước — chúng đạt tối đa 0.60·r) đi qua hàm này KHÔNG ĐỔI MỘT BIT.
    """
    m = float(np.hypot(sx, sy).max())
    if m <= cap or m <= 0.0:
        return
    k = np.float32(cap / m)
    sx *= k
    sy *= k


def _build_coarse(h: int, w: int, p: LiquifyParams) -> tuple[np.ndarray, np.ndarray]:
    """
    Trường vận tốc trên LƯỚI THÔ, đơn vị PIXEL của khung đầy đủ.

    Toạ độ lưới theo quy ước NỬA PIXEL của `cv2.resize` — ô `c` nằm ở `(c+0.5)·w/g − 0.5`. Đây
    là bài học đắt nhất của `reshape.displacement` (xem khối ghi chú dài ở đó): quy ước
    "align_corners" lệch nửa ô, và nửa ô ở 8192px là 30 pixel sai số dội thẳng vào ảnh.

    DUYỆT NÉT THEO ĐÚNG THỨ TỰ DANH SÁCH, và đó là điều kiện để `smooth`/`erase` có nghĩa: chúng
    sửa cái đang có, nên "cái đang có" phải là tổng của đúng những nét vẽ TRƯỚC chúng. Cũng
    thứ tự ấy quyết định nét nào bị vùng băng chặn (chỉ những nét đứng SAU `freeze`).

    KHỔ MẢNG TRẢ VỀ: `grid_dims` khi không có nét canh nào (đường cũ, từng bit); `integrate_dims`
    khi có — xem khối «ĐÓNG BĂNG / RÃ BĂNG» đầu file. Người gọi duy nhất (`reshape.liquify_map`)
    `cv2.resize` về khổ tích phân trong cả hai trường hợp nên không phải biết điều này.
    """
    gh, gw = grid_dims((h, w))
    vx = np.zeros((gh, gw), np.float32)
    vy = np.zeros((gh, gw), np.float32)

    # Toạ độ PIXEL của từng cột / hàng lưới. Tính một lần, dùng cho mọi chấm.
    colx = ((np.arange(gw, dtype=np.float32) + 0.5) * w / gw - 0.5)
    rowy = ((np.arange(gh, dtype=np.float32) + 0.5) * h / gh - 0.5)
    long_edge = float(max(w, h))
    cell = w / float(gw)              # bề rộng một ô lưới, pixel — để đổi bán kính cọ sang ô
    sxb = syb = None                  # ô nháp của MỘT nét, cấp một lần rồi dùng lại
    # VÙNG ĐÓNG BĂNG. `None` cho tới nét `freeze` ĐẦU TIÊN: preset không có nét canh nào đi đúng
    # từng dòng lệnh cũ, nên ra đúng từng bit như trước RS-02. Từ nét ấy trở đi trường sống trên
    # LƯỚI TÍCH PHÂN trong `ice`, còn `vx`/`vy` chỉ là Ô GOM các nét cộng chưa đổ sang.
    ice: _Guarded | None = None
    pend = False

    for stroke in p.strokes:
        if not getattr(stroke, "enabled", True):
            continue
        mode = str(getattr(stroke, "mode", "push") or "push")
        if mode not in MODES:
            continue
        strength = float(getattr(stroke, "strength", 0.0) or 0.0)
        rp = float(getattr(stroke, "radius", 0.0) or 0.0) * long_edge

        # ------------------------------------------------------------------ hai kiểu CANH
        if mode in GUARD_MODES:
            # KHÔNG đọc `strength` (kể cả 0): vùng đã tô là đóng băng TRỌN, xem `_guard_mask`.
            if rp < 1.0:
                continue
            if mode == "thaw" and ice is None:
                continue                          # chưa có gì để rã
            pts = _stamp_points(stroke, w, h)
            if len(pts) == 0:
                continue
            guard = ice if ice is not None else _Guarded(h, w)
            g = _guard_mask(pts, rp, guard.gh, guard.gw, h, w, guard.gcolx, guard.growy)
            if not g.any():
                continue
            if ice is None:
                ice = guard
                ice.open(vx, vy)                  # chuyển lưới, đúng một lần
            elif pend:
                ice.pour(vx, vy)                  # nét chờ đi qua vùng băng CŨ, không phải mới
            pend = False
            ice.repaint(mode, g)
            continue

        if strength == 0.0 or rp < 1.0:
            continue
        pts = _stamp_points(stroke, w, h)
        if len(pts) == 0:
            continue

        # ------------------------------------------------------------------ hai kiểu SỬA trường
        if mode in OPERATOR_MODES:
            # Chỉ ĐỘ LỚN có nghĩa: không có "làm mượt ngược" hay "tẩy ngược", nên dấu và công tắc
            # đảo chiều bị bỏ ở đây thay vì lặng lẽ làm một việc thứ ba.
            if ice is not None:
                # ĐÃ CÓ VÙNG BĂNG: sửa thẳng trên lưới tích phân, và vùng băng cũng không bị tẩy /
                # làm mượt (Photoshop: Reconstruct không đụng vùng Freeze).
                if pend:
                    ice.pour(vx, vy)
                    pend = False
                wgt = _stroke_mask(pts, rp, min(abs(strength) / 100.0, 1.0),
                                   ice.ih, ice.iw, h, w, ice.colx, ice.rowy)
                ice.operate(mode, wgt, rp)
                continue
            wgt = _stroke_mask(pts, rp, min(abs(strength) / 100.0, 1.0),
                               gh, gw, h, w, colx, rowy)
            if not wgt.any():
                continue
            if mode == "erase":
                vx *= (1.0 - wgt)
                vy *= (1.0 - wgt)
            else:
                # LỌC CẢ TRƯỜNG rồi mới trộn theo mặt nạ, không lọc riêng hộp cọ. Lưới thô là
                # 100×66 ở 1600px nên một lượt Gauss mất ~0.05 ms — rẻ hơn hẳn việc phải xử lý
                # tay phần đệm quanh hộp, mà thiếu đệm thì mép hộp tự nó thành một nếp gãy mới.
                # Ngoài vùng cọ `wgt = 0`, nên trường ở đó giữ nguyên TỪNG BIT.
                sigma = max(SMOOTH_SIGMA_MIN_CELLS, rp * SMOOTH_SIGMA_FRAC / cell)
                bx = cv2.GaussianBlur(vx, (0, 0), sigma, borderType=cv2.BORDER_REPLICATE)
                by = cv2.GaussianBlur(vy, (0, 0), sigma, borderType=cv2.BORDER_REPLICATE)
                vx += wgt * (bx - vx)
                vy += wgt * (by - vy)
            continue

        # ------------------------------------------------------------------ năm kiểu CỘNG
        #
        # DỰNG RIÊNG TỪNG NÉT VÀO Ô NHÁP RỒI MỚI CỘNG VÀO TRƯỜNG CHUNG. Phải riêng vì trần biên
        # độ (`MODE_MAX_DISP`) tính theo BÁN KÍNH CỌ, mà bán kính là thuộc tính của NÉT — cộng
        # thẳng vào trường chung rồi mới ép trần thì một nét cọ nhỏ bị trần của nét cọ to bên
        # cạnh tha cho, hoặc ngược lại. Ô nháp là 100×66 float32 ở 1600px = 26 KB.
        gain = strength / 100.0 * _MODE_SIGN[mode]
        if getattr(stroke, "reverse", False):
            gain = -gain
        if sxb is None:
            sxb = np.zeros((gh, gw), np.float32)
            syb = np.zeros((gh, gw), np.float32)
        else:
            sxb.fill(0.0)
            syb.fill(0.0)

        for i in range(len(pts)):
            cx, cy = float(pts[i, 0]), float(pts[i, 1])

            if mode == "push":
                if i == 0:
                    continue                      # chấm đầu chưa có hướng đi
                dxs = cx - float(pts[i - 1, 0])
                dys = cy - float(pts[i - 1, 1])
                # Dấu TRÙNG TOẠ ĐỘ (do `Flow` nhả ra khi giữ yên chuột) không có hướng đi, nên
                # `push` bỏ qua nó. Đây là hành vi ĐÚNG chứ không phải thiếu sót: miết ngón tay
                # mà không di chuyển thì đất sét cũng không đi đâu, và Photoshop cũng vậy.
                if dxs == 0.0 and dys == 0.0:
                    continue

            win = _window(cx, cy, rp, gh, gw, h, w, colx, rowy)
            if win is None:
                continue
            r0, r1, c0, c1, ox, oy, fall = win

            if mode == "push":
                sxb[r0:r1 + 1, c0:c1 + 1] += np.float32(dxs * gain * PUSH_GAIN) * fall
                syb[r0:r1 + 1, c0:c1 + 1] += np.float32(dys * gain * PUSH_GAIN) * fall
                continue

            amp = np.float32(gain * STAMP_GAIN)
            if mode in ("bloat", "pucker"):
                # Hướng RA XA tâm; `pucker` đã mang dấu âm trong `gain` nên cùng một dòng code
                # cho ra co. Chuẩn hoá bằng BÁN KÍNH CỌ chứ không bằng `d` — chia cho `d` thì
                # ngay tâm chấm ra vô cực. Nhân lại với `rp` ở dưới nên `ox/rp · rp = ox`; viết
                # tách ra để thấy rõ đại lượng nào là hướng đơn vị và đại lượng nào là biên độ.
                cxx = amp * np.broadcast_to(ox[None, :], fall.shape) * fall
                cyy = amp * np.broadcast_to(oy[:, None], fall.shape) * fall
            else:                                  # twirl · twirl_ccw
                # Vuông góc với bán kính. Trong hệ toạ độ ảnh (y hướng XUỐNG), (−oy, ox) là
                # chiều KIM ĐỒNG HỒ trên màn hình: điểm bên phải tâm đi xuống.
                cxx = amp * np.broadcast_to((-oy)[:, None], fall.shape) * fall
                cyy = amp * np.broadcast_to(ox[None, :], fall.shape) * fall

            sxb[r0:r1 + 1, c0:c1 + 1] += cxx
            syb[r0:r1 + 1, c0:c1 + 1] += cyy

        _cap_amplitude(sxb, syb, MODE_MAX_DISP[mode] * rp)
        # Khi đã có vùng băng, `vx`/`vy` là Ô GOM: nét vẫn dựng + ghìm trần trên lưới thô ĐÚNG như
        # mọi khi (nên xa vùng băng nó ra y hệt nét không-băng), và `_Guarded.pour` mới nhân `1 − frozen`.
        # SAU trần biên độ chứ không trước: trần giữ HÌNH DẠNG của nét bằng một hệ số chung, còn
        # vùng băng chỉ được phép làm nét NHỎ ĐI — nhân trước thì trần kéo phần còn lại lên bù,
        # tức đóng băng một chỗ lại làm chỗ khác mạnh thêm.
        vx += sxb
        vy += syb
        pend = ice is not None

    if ice is None:
        return vx, vy
    if pend:
        ice.pour(vx, vy)
    return ice.total()


def coarse_velocity(shape: tuple[int, int], p: LiquifyParams | None
                    ) -> tuple[np.ndarray, np.ndarray] | None:
    """
    Trường vận tốc trên LƯỚI THÔ (hoặc trên lưới tích phân nếu preset có nét `freeze` — xem
    `_build_coarse`), đơn vị pixel của khung đầy đủ. None nếu không có nét nào.

    Đây là vận tốc THUẬN ("nội dung ảnh đi về hướng này"), CHƯA tích phân và CHƯA đảo dấu cho
    `cv2.remap`. Người gọi (`reshape`) lo hai việc đó — để đúng MỘT chỗ trong repo biết cách đổi
    giữa "trường" và "ánh xạ", thay vì hai chỗ có thể lệch nhau.

    TRẢ VỀ LƯỚI THÔ CHỨ KHÔNG PHẢI CỠ ẢNH, và đó là quyết định hiệu năng chứ không phải tiện
    tay. Phép tích phân scaling-and-squaring chạy 6 vòng × 2 kênh = 12 lần `cv2.remap`. Đo ở
    1600px: trên trường cỡ ảnh mất 30.7 ms, trên lưới 100×66 mất 0.5 ms — mà kết quả lệch nhau
    dưới 0.02 px vì trường vốn TRƠN (đó cũng là tiền đề đã cho phép `reshape` giải MLS trên lưới
    192²). Ở export 45 MP thì khác biệt là vài giây.
    """
    if not touched(p):
        return None
    assert p is not None
    h, w = int(shape[0]), int(shape[1])
    key = (h, w, signature(p))
    if _FIELD_MEMO.get("k") == key:
        return _FIELD_MEMO["v"]

    built = _build_coarse(h, w, p)
    # TRƯỜNG TOÀN 0 THÌ TRẢ None, KHÔNG TRẢ MỘT MẢNG 0. Xảy ra thật: một nét `erase` hết cỡ phủ
    # kín nét đẩy trước đó. Trả mảng 0 thì `reshape.liquify_map` vẫn dựng ánh xạ đồng nhất và
    # `cv2.remap` vẫn nội suy lại toàn ảnh — không đổi hình nhưng MỀM ĐI. Người dùng tẩy sạch
    # phải nhận lại đúng tấm ảnh cũ, từng bit.
    out: tuple[np.ndarray, np.ndarray] | None = built
    if not built[0].any() and not built[1].any():
        out = None
    if out is not None:
        for a in out:
            a.flags.writeable = False    # xem ghi chú chỉ-đọc ở `reshape.displacement`
    _FIELD_MEMO["k"], _FIELD_MEMO["v"] = key, out
    return out


def velocity(shape: tuple[int, int], p: LiquifyParams | None
             ) -> tuple[np.ndarray, np.ndarray] | None:
    """
    Trường vận tốc CỠ ĐẦY ĐỦ, đơn vị pixel. Dùng để ĐO và để kiểm tra, không nằm trên đường
    dựng ảnh — đường đó đi qua `coarse_velocity` rồi mới phóng phần đã tích phân.
    """
    v = coarse_velocity(shape, p)
    if v is None:
        return None
    h, w = int(shape[0]), int(shape[1])
    return (np.ascontiguousarray(cv2.resize(v[0], (w, h), interpolation=cv2.INTER_CUBIC), np.float32),
            np.ascontiguousarray(cv2.resize(v[1], (w, h), interpolation=cv2.INTER_CUBIC), np.float32))


def stroke_digest(p: LiquifyParams | None) -> str:
    """Chuỗi ngắn nhận diện tổ hợp nét — cho log và cho khoá cache ở tầng trên."""
    return hashlib.blake2b(repr(signature(p)).encode("utf-8"), digest_size=8).hexdigest()


__all__ = [
    "MODES", "ADDITIVE_MODES", "OPERATOR_MODES", "GUARD_MODES",
    "GUARD_GAIN", "GUARD_SLOPE", "GUARD_TOE", "GUARD_CELLS", "GRID_DIV", "INTEGRATE_STEPS",
    "SPACING_DEFAULT", "FLOW_DEFAULT", "SMOOTH_SIGMA_FRAC", "MODE_MAX_DISP",
    "LiquifyStroke", "LiquifyParams",
    "touched", "signature", "grid_dims", "integrate_dims", "coarse_velocity", "velocity",
    "stroke_digest",
]
