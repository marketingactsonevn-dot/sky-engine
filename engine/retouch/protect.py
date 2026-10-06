"""
BẢO VỆ WARP THEO TRỌNG SỐ — mặt nạ 0..1 nói "pixel này được phép biến dạng bao nhiêu".

VÌ SAO KHÔNG PHẢI NHỊ PHÂN, và vì sao đó là điểm mấu chốt của cả file.
Mặt nạ nhị phân (hoặc mặt nạ mềm QUÁ HẸP) biến ranh giới thành một bậc thang trong ĐẠO HÀM của
trường dịch chuyển. Trường vẫn liên tục, nhưng đạo hàm nhảy bậc — mắt người bắt đúng loại gián
đoạn đó trên da. Và nếu bậc đủ dốc thì định thức Jacobian ĐỔI DẤU: ảnh tự gấp lên chính nó.

    ĐÂY KHÔNG PHẢI LO XA. Đo trên 4 ảnh thật × 40 slider kéo hết cỡ, mặt nạ bảo vệ HIỆN TẠI của
    engine (`masks.protect`, feather 0.012 IPD quanh mống mắt) tạo ra 3171 pixel có định thức
    Jacobian ≤ 0, trong khi trường MLS thô ở CHÍNH những slider đó có 0. Riêng `eye_distance_l`/
    `eye_distance_r`: thô 0 → sau `mc.protect` là 418/114/92/126 pixel trên bốn ảnh. Nếp gấp nằm
    sát vành mống mắt. Nguyên nhân là số học chứ không phải cài đặt: mặt nạ chuyển từ 0 lên 1
    trong bề rộng L thì độ dốc lớn nhất của smoothstep là 1.5/L, và ánh xạ gấp khi |d|·1.5/L > 1.
    Hai thanh đó dịch tối đa 0.0485 IPD nên cần L > 0.073 IPD; engine đang dùng 0.012 IPD, tức
    hụt 6 lần.

    BỐN CON SỐ 418/114/92/126 ĐO TRÊN THANH CHUNG `eye_distance`, trước khi nó tách đôi
    04/08/2026 — và chúng KHÔNG phải đo lại. Thanh chung khai `mirror_pair=True`, tức mỗi nửa vốn
    đã nhận TRỌN `max_disp` chứ không phải nửa nó: ở +100 thanh cũ cho nửa `l` 0.02800 IPD và nửa
    `r` 0.03500, hai thanh tách cho ĐÚNG hai con số ấy. Biên độ mỗi nửa không đổi ⇒ ngân sách L
    của mỗi nửa không đổi, và ràng buộc L > 0.073 IPD vẫn là ràng buộc của CẢ HAI khoá mới.

    Hệ quả cho thiết kế: BỀ RỘNG CHUYỂN TIẾP KHÔNG PHẢI HẰNG SỐ THẨM MỸ, nó là một RÀNG BUỘC
    TOÁN HỌC phụ thuộc biên độ đang kéo. Xem `FOLD_SAFETY` và tham số `disp_ipd` của `weights()`.

BA MỨC, CỐ Ý KHÔNG GỘP LÀM MỘT:

  HARD (đúng 0, không thương lượng)
      mống mắt, răng, nền ở XA viền mặt.
      Sai một pixel ở đây là hỏng trông thấy: mống mắt méo = mắt búp bê; răng méo = cười nhựa;
      nền dịch = hậu cảnh gợn sóng quanh đầu. Chúng được tô 0 ở LÕI, nở thêm `HARD_GUARD_CELLS`
      ô lưới làm việc, nên nội suy song tuyến tính lên khổ gốc giữ nguyên 0 TUYỆT ĐỐI (nội suy
      tuyến tính của toàn số 0 vẫn là 0). Đó là lý do đo được đúng 0.0000 px chứ không phải "gần 0".

  SOFT (sàn > 0, chuyển tiếp theo KHOẢNG CÁCH tính bằng IPD)
      ranh giới hàm–cổ, ranh giới tai–mặt, chân mày (khi không phải slider chân mày), lông mi
      (khi không phải slider mắt), khoang miệng (khi không phải slider miệng).
      SÀN KHÁC 0 LÀ CÓ CHỦ Ý: đóng băng tuyệt đối một vùng giáp da thì khi mặt co lại sẽ hở một
      khe ngay chỗ tiếp giáp — người dùng đọc đó là lỗi nặng hơn cả rò rỉ.
      TÓC TỪNG ĐỨNG ĐẦU DANH SÁCH NÀY, gỡ 03/08/2026. Bài học không phải "sàn sai" mà là: mọi
      lớp trên đây nằm CẠNH vùng làm việc của slider, riêng tóc nằm ĐÈ LÊN nó. Một lớp bảo vệ có
      mép cắt ngang chính đường viền mặt thì không làm slider yếu đều — nó làm viền gãy khúc.
      Luật rút ra, áp cho mọi lớp thêm sau này: đo phân bố trọng số DỌC THEO đường viền, đừng đo
      trung bình trên mặt nạ.

  CONFIDENCE-WEIGHTED (trọng số = độ tin cậy)
      MediaPipe KHÔNG trả điểm tin cậy cho từng landmark — đã kiểm, `face_landmarks` chỉ có toạ
      độ. Nên độ tin cậy ở đây được ĐO chứ không được hỏi: bên TRONG viền mặt, chỗ nào bộ phân
      vùng nói "không phải da mặt, không phải bộ phận của mặt, không phải tóc" thì ở đó có VẬT
      KHÁC che — bàn tay, cây son, gọng kính, micro. Landmark tại đó là ngoại suy của model chứ
      không phải quan sát, nên biến dạng theo nó là biến dạng theo phỏng đoán.
      Cách này bắt vật che BẤT KỲ mà không cần một lớp riêng cho từng loại vật. Nói thẳng phần
      chưa chứng minh được: bốn ảnh mẫu KHÔNG có kính, không có tay che, nên nhánh này mới chỉ
      được kiểm bằng vật che DỰNG NHÂN TẠO (bàn đo `bench/do_protect.py`), chưa kiểm trên ca thật.

TRƯỜNG ẢNH HƯỞNG RIÊNG CHO TỪNG SLIDER — KHÔNG PHẢI MỘT BÁN KÍNH MLS CHUNG.
`weights()` nhận `slider_key` và nhân thêm một BAO ẢNH HƯỞNG dựng từ `anatomy.SLIDER_LANDMARKS`:
khoảng cách tới chính những landmark mà slider đó sở hữu. Tăng một bán kính chung thì mọi slider
cùng phình ra và cùng rò thêm; ở đây `temple_l` bị giới hạn quanh thái dương còn `chin_length` bị
giới hạn quanh cằm, độc lập nhau.

VÙNG NÀO ĐƯỢC THẢ RA THÌ SUY TỪ GIẢI PHẪU, KHÔNG PHẢI TỪ DANH SÁCH TAY.
Một slider được phép động vào KHOANG MIỆNG khi chính tập landmark của nó đã chứa môi. RĂNG là
ngoại lệ hard tuyệt đối: thay đổi bề rộng miệng không được co giãn hình răng. Bản cũ thả răng
theo slider môi để tránh fold, nhưng nghiệm mới đã có field theo nhóm + topology flow; đo lại
4 ảnh thật cho răng đứng 0.0000 px, final fold=0, quad=0 và vẫn giữ 96.6–100% biên độ.

CACHE — QUY ƯỚC SỐ 2 CỦA REPO.
Hai model (MediaPipe multiclass cho TÓC, EasyPortrait cho răng/mày/mắt/môi) chạy MỘT LẦN cho mỗi
"image revision", và kết quả nằm ở LƯỚI LÀM VIỆC CỐ ĐỊNH (512 cạnh dài) chứ không ở khổ người
gọi. Kéo slider KHÔNG chạm vào model: `weights()` chỉ còn vài phép số học trên lưới 512 rồi một
lần resize.

  Vì sao KHÔNG dùng `MaskCache.field`: nó CỐ Ý trả `None` khi `parse` dùng được (xem masks.py),
  mà `parse` là EasyPortrait — 8 lớp, KHÔNG CÓ TÓC. Tóc chỉ có ở `segment.segment()`. Nên module
  này giữ cache riêng cho `segment`, và DÙNG LẠI `mc.parse` cho phần EasyPortrait thay vì chạy
  lại model đắt nhất trong chuỗi.

  `revision` là tham số của NGƯỜI GỌI, không phải thứ đoán được từ nội dung ảnh. Đã đo: thu nhỏ
  cùng một tấm ảnh xuống 900/1400/2400 cho ảnh thumbnail lệch nhau trung bình 0.04 mức xám (max
  1) — đủ để MỌI cách băm nội dung ra khoá khác nhau giữa preview và export. Nên preview và export
  chỉ dùng chung nguồn mask khi người gọi truyền cùng một `revision`. Không truyền thì lùi về chữ
  ký nội dung: vẫn đúng, vẫn nhanh khi kéo slider (cùng một mảng), chỉ mất phần dùng chung giữa
  hai khổ. Giá của việc mất đó đã đo: IoU lớp tóc giữa `segment@1400` và `segment@full` là
  0.996–0.999, tức lệch dưới 0.4% diện tích chứ không phải hai mask khác nhau.

CHI PHÍ ĐÃ ĐO (M1 Pro, ảnh mẫu 1, cùng một khuôn mặt ở ba khổ):
    khổ            dựng trường   cache trúng   weights() lần đầu   lặp lại   lưới làm việc
    934×1400        1779 ms        0.05 ms         12.7 ms         1.8 ms      512×342
    1601×2400       1254 ms        0.08 ms         14.1 ms         4.8 ms      512×342
    5464×8192       1537 ms        0.04 ms        132.8 ms       137.4 ms      512×342
Lưới làm việc KHÔNG đổi theo độ phân giải — đó là toàn bộ ý đồ. "Dựng trường" gần như toàn bộ là
hai model (140–150 ms + 418–701 ms) và chỉ chạy một lần cho mỗi revision. Phần 133 ms ở 44.8 MP
là `cv2.resize` một mặt phẳng 45 MP, và tránh được bằng `ProtectField.work_weights()`.

ĐƠN VỊ: mọi bán kính/feather trong file này theo IPD, không bao giờ theo pixel — luật số 1.
QUY ƯỚC BÊN: hậu tố `_l` = bên TRÁI CỦA NGƯỜI ĐƯỢC CHỤP = u DƯƠNG trong `Face.to_canonical`.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass, field as _dc_field

import cv2
import numpy as np

from . import anatomy

# =================================================================================================
# Hằng số — TẤT CẢ theo IPD
# =================================================================================================

#: Cạnh dài của lưới làm việc. Bằng `segment.WORK_LONG_EDGE` KHÔNG phải trùng hợp: mọi mặt phẳng
#: xác suất của bộ phân vùng vốn đã sống ở lưới đó, nên dựng mask ở cùng lưới thì không có phép
#: nội suy nào bị làm hai lần. Mọi thứ trong file này là TRƯỜNG TRƠN (chuyển tiếp hẹp nhất là
#: 0.05 IPD ≈ 5 ô lưới), nên nội suy lên khổ gốc không mất gì — cùng lập luận với lưới MLS 192²
#: của `reshape.displacement`, và nó cũng là thứ giữ chi phí gần như không đổi theo độ phân giải.
WORK_LONG_EDGE = 512

# Hai model nguồn không được nhìn hai raster khác nhau chỉ vì một raster là preview 1600px còn
# raster kia là export 45 MP. Chuẩn hoá trước suy luận làm biên tóc/bộ phận bất biến theo khổ,
# đồng thời đúng native input lớn nhất của EasyPortrait. Trường khoảng cách cuối vẫn ở 512.
SOURCE_LONG_EDGE = 1024

#: Bao ảnh hưởng của một slider: bán kính LÕI (trọng số 1) và dải suy giảm, quanh chính những
#: landmark của slider đó. Tổng 0.62 IPD nghe rộng, nhưng nó phải bao được cả da lân cận — biến
#: dạng phải TAN dần vào da chứ không dừng đột ngột ở mép cụm landmark.
ENV_CORE = 0.22
ENV_FEATHER = 0.40

#: Sàn cho từng vùng SOFT: phần chuyển động còn được giữ ở LÕI của vùng đó.
#:
#: ── HỒ SƠ: LỚP TÓC TỪNG Ở ĐÂY, ĐÃ GỠ 03/08/2026 ──────────────────────────────────────────
#: `HAIR_FLOOR = 0.08` từng đứng đầu danh sách này, kèm bảng đo đánh đổi trên 4 ảnh × 40
#: slider (sàn cố định, chưa thích ứng):
#:      sàn   rò TB   p90    max    giữ TB
#:      0.05   1.5%   3.7%  20.9%   66.2%
#:      0.08   2.2%   5.7%  29.4%   66.6%   ← từng chọn
#:      0.12   3.1%   8.3%  38.1%   67.1%
#:      0.18   4.3%  11.8%  47.4%   67.9%
#:      0.24   5.3%  15.0%  54.0%   68.7%
#: Bảng vẫn ĐÚNG về thứ nó đo: hạ sàn cắt rò rỉ hơn ba lần mà gần như không lấy đi biên độ
#: TRUNG BÌNH. Sai lầm nằm ở chỗ nó đo trên TOÀN mặt nạ, nên nó không thể thấy thứ giết
#: người dùng — biên độ phân bố thế nào DỌC THEO ĐƯỜNG VIỀN. Đo lại 03/08 bằng cách lấy mẫu
#: `weights()` tại chính các knot của đường viền: `temple_l` chạy 0.131, `cheekbone_l` 0.242
#: trong khi đoạn viền giáp nền ngay cạnh chạy ~1.0. Hai đoạn liền nhau chênh hơn sáu lần thì
#: viền không "yếu đi" mà GÃY KHÚC — đó là vết lõm ở thái dương.
#: Cái giá đã biết và Đại ca chấp nhận: tóc nay trượt theo mặt 100%.
NECK_FLOOR = 0.12
EAR_FLOOR = 0.15
BROW_FLOOR = 0.30
LASH_FLOOR = 0.35
CAVITY_FLOOR = 0.15

#: Bề rộng chuyển tiếp CƠ SỞ của các ranh giới SOFT, theo IPD. Đây là SÀN, không phải giá trị
#: cuối: `weights()` nới rộng thêm khi biên độ dịch chuyển đòi hỏi (xem `FOLD_SAFETY`).
SOFT_FEATHER = 0.10
HARD_FEATHER = 0.06

#: Hệ số an toàn chống fold-over. Ánh xạ gấp khi |d| · max|∇W| > 1, và smoothstep bề rộng L có
#: max|∇W| = 1.5/L ⇒ điều kiện an toàn là L > 1.5·|d|. Lấy 2.2 chứ không lấy 1.5 vì (a) trường
#: dịch chuyển của MLS tự nó đã có gradient khác 0, phần đó ăn vào ngân sách, và (b) `d` dùng ở
#: đây là CỰC ĐẠI toàn ảnh chứ không phải giá trị tại chính chỗ mặt nạ dốc. Đo được: 2.2 đưa
#: fold-over do mặt nạ sinh ra về 0 trên toàn bộ 4 ảnh × 40 slider; 1.5 còn sót.
FOLD_SAFETY = 2.2

#: Trần cho bề rộng chuyển tiếp. Không có trần thì một slider biên độ lớn sẽ nới feather tới mức
#: mặt nạ không còn bảo vệ gì — thà chấp nhận rủi ro fold-over còn hơn im lặng tắt bảo vệ, vì
#: fold-over thì `foldover()` bắt được còn "mặt nạ rỗng" thì không ai thấy.
FEATHER_MAX = 0.26

#: Nền: từ viền mặt trở ra. Trong `fade_in` thì tự do; ngoài `fade_out` thì ĐÚNG 0.
#: Hai số này CỐ Ý rộng hơn `EngineTuning.warp_fade_in/out` (0.35/0.75), để khi người tích hợp
#: nhân cả hai vào nhau thì mặt nạ này không siết thêm biên độ hợp lệ của slider — nó chỉ thêm
#: phần "nền theo phân vùng" mà hàng rào hình học không nhìn thấy.
BG_FADE_IN = 0.45
BG_FADE_OUT = 0.95

#: Nền theo PHÂN VÙNG (khác nền theo hình học): chỗ model nói "không phải người" nhưng vẫn gần
#: mặt — ví dụ khe giữa tóc và vai. Sàn cao hơn `NECK_FLOOR`/`EAR_FLOOR` vì đây thường là dải hẹp
#: sát viền, và siết mạnh một dải hẹp là tạo đúng cái đường gãy mà cả file này tránh — đúng cái
#: bẫy mà lớp tóc đã sập vào và bị gỡ vì nó (03/08/2026).
BG_SEG_FLOOR = 0.25

#: Ngưỡng HARD cho lớp `others` (vật cầm). 0.50: khảo sát 43 vùng / 8 ảnh cho báo động nhầm
#: 0/28 trên tay + tóc + nền ở ngưỡng này — vật là lớp duy nhất vượt được nó.
OCCL_HARD_T = 0.50

#: Diện tích tối thiểu của một thành phần vật cầm, đơn vị IPD². Dưới mức ~0.06×0.06 IPD là mảnh
#: vụn phân vùng — ghim cứng chúng chỉ rải các chấm keep=0 li ti làm trường lốm đốm.
OCCL_MIN_AREA_IPD2 = 0.004

#: Chỉ TIN vào "model nói không phải người" khi đã ra ngoài viền mặt bấy nhiêu IPD.
#: Biên của bộ phân vùng và viền mặt của MediaPipe KHÔNG trùng nhau — đo được: bật lớp này ngay
#: từ 0.05 IPD kéo trọng số ở lõi giải phẫu của `cheekbone_l`/`face_l`/`v_shape_l` xuống
#: 0.72–0.74, tức mất một phần tư biên độ chỉ vì hai đường viền lệch nhau vài pixel. Ngoài ra
#: nền NGAY SÁT viền vốn PHẢI dịch một chút: thu gọn mặt là để lộ nền ra, ghim cứng nó ở đó thì
#: thành một vành cứng quanh đầu.
BG_SEG_IN = 0.14

#: Nở lõi vùng HARD thêm bấy nhiêu Ô LƯỚI LÀM VIỆC. Nội suy song tuyến tính lên khổ gốc chỉ giữ
#: được 0 ở nơi CẢ BỐN ô lân cận đều bằng 0, nên lõi phải dày hơn một ô. Đây là lý do kỹ thuật
#: khiến "mống mắt dịch 0.0000 px" là một khẳng định về kiến trúc chứ không phải về may mắn.
#:
#: 3 chứ không phải 2. Với 2 ô, đo được trên ảnh IPD 159 px (mống mắt chỉ còn 7.5 ô lưới): trọng
#: số ĐÚNG TẠI vành mống mắt là 2.3e-3 thay vì 0, và dịch chuyển còn lại 0.0034 px. Nguồn là phép
#: rasterise: tâm mống mắt rơi ở 217.51 ô nên bị làm tròn lệch 0.49 ô, còn hình tròn rời rạc thì
#: NỘI TIẾP nên hụt thêm nửa ô. Hai nửa ô đó ăn hết ngân sách 2 ô. (Tâm đã chuyển sang toạ độ
#: cố định-điểm bên dưới, nhưng ngân sách vẫn phải chịu được lỗi rasterise của chính đường tròn.)
HARD_GUARD_CELLS = 3.0

#: Bit phần lẻ cho `cv2.circle` (toạ độ cố định-điểm). 4 bit = 1/16 ô lưới, đủ để tâm mống mắt
#: không bị làm tròn — xem đoạn trên.
CIRCLE_SHIFT = 4

#: Lông mi: vành NGOÀI quanh viền mắt (mi mọc ngoài đa giác mắt, không nằm trong nó).
LASH_GROW = 0.09

#: Tai: MediaPipe face mesh KHÔNG có điểm tai — đã kiểm cả 478 điểm, không điểm nào ra ngoài viền
#: mặt ở tầm tai. Nên tai phải dựng bằng HÌNH HỌC + PHÂN VÙNG: dải ngoài viền mặt, hai bên, ở
#: tầm giữa chân mày và chân mũi, VÀ bộ phân vùng phải nói chỗ đó là DA. Điều kiện "là da" là
#: phần quan trọng nhất: nếu chỗ đó là tóc thì lớp tóc lo, nếu là phông thì lớp nền lo, và chồng
#: ba lớp lên cùng một pixel là cách chắc chắn để giết luôn slider viền mặt.
#:
#: `EAR_IN` (khoảng cách TỐI THIỂU ra ngoài viền) là hằng số đắt giá nhất trong nhóm này. Bản
#: trước để 0.02 IPD, tức lõi vùng cấm chạm gần như đúng đường viền mặt, và đo được nó kéo
#: `cheekbone_l` xuống còn 0.41–0.42 và `face_l` còn 0.46–0.47 — hai slider viền mặt gần như tắt.
#: 0.18 IPD đẩy lõi ra khỏi đường viền đúng một khoảng lớn hơn feather, nên đường viền tự do.
EAR_V_TOP, EAR_V_BOT = -0.15, 0.62
EAR_IN = 0.18              # khoảng cách tối thiểu ra ngoài viền mặt trước khi bắt đầu cấm
EAR_OUT = 0.60             # mép ngoài của dải

#: Cổ: dưới đáy viền mặt. Đường hàm PHẢI được phép dịch (không thì slider hàm chết), nên vùng cấm
#: bắt đầu cách đáy viền một khoảng rồi mới siết.
NECK_BELOW = 0.12

#: HỒ SƠ (đã gỡ 03/08/2026): `HAIR_COV_LO/HI = 0.15, 0.60` từng làm sàn tóc THÍCH ỨNG theo tỉ lệ
#: landmark của slider nằm trong mask tóc, đo trên 4 ảnh:
#:      temple_l 0.27 (tới 0.55) · temple_r 0.27 (tới 0.45) · face_width_l 0.13 ·
#:      forehead_height 0.12 · cheekbone_l 0.09 · jaw_l 0.07 · … · jaw_r 0.00 · mọi slider
#:      mắt/mũi/miệng ≤ 0.02
#: Cơ chế thích ứng đó nhận ra đúng vấn đề — "thái dương của người để tóc phủ LÀ một slider của
#: tóc" — nhưng chữa bằng cách nới sàn theo TRUNG BÌNH cả cụm. Ảnh thật thì cụm ấy nằm nửa trong
#: nửa ngoài mask, nên nới trung bình vẫn để lại đúng cái mép sắc chạy ngang đường viền.
#: `hair_coverage()` vẫn còn, nay chỉ để ĐO và giải thích ("thái dương ảnh này nằm 91% dưới tóc"),
#: không còn điều khiển gì.

#: Vật che: cường độ phạt theo độ tin cậy. 1.0 = tin tuyệt đối vào bộ phân vùng.
OCCLUDE_STRENGTH = 0.85

#: Ngưỡng bão hoà cho mỗi model TRƯỚC khi nhân hai ý kiến với nhau. Xem bảng đo ở phần
#: CONFIDENCE trong `field()`. Trên 0.65 là "chắc chắn thuộc về đầu người", dưới 0.35 là "chắc
#: chắn không". Cả hai model đều cho ≥ 0.9 trên da thật nên vùng bão hoà này không phạt nhầm.
CONF_LO, CONF_HI = 0.35, 0.65

#: Tự che do quay đầu: quay càng gắt thì viền bên XA càng là ngoại suy. Hệ số nhỏ vì ảnh studio
#: hiếm khi quay quá 15° — đo trên 4 ảnh mẫu: |yaw| = 0.6°–9.4°, tức nhánh này gần như không tác
#: dụng ở đây. Nó tồn tại cho ảnh ngoài bộ mẫu, và CHƯA chứng minh được trên ca thật.
YAW_STRENGTH = 0.35

#: Biên độ dự phòng (IPD) khi người gọi không nói slider đang kéo mạnh cỡ nào. Suy từ bảng
#: `reshape.SLIDERS` khi import được; 0.08 là giá trị lớn nhất trong bảng đó (amp 0.04 × 2 do
#: mirror), nên dùng nó là an toàn theo hướng "rộng quá" chứ không "hẹp quá".
DEFAULT_DISP_IPD = 0.08


# =================================================================================================
# Nhóm slider — suy từ GIAO TẬP LANDMARK, không phải từ danh sách tay
# =================================================================================================


def _mirror_of(seq) -> list[int]:
    return [int(anatomy.MIRROR[i]) for i in seq]


def _both(*seqs) -> frozenset:
    out: set[int] = set()
    for s in seqs:
        out.update(int(i) for i in s)
        out.update(_mirror_of(s))
    return frozenset(out)


#: Tập landmark của từng BỘ PHẬN được bảo vệ. Dùng để hỏi "slider này có sở hữu bộ phận đó không".
LIP_LANDMARKS = _both(anatomy.LIP_OUTUP_R, anatomy.LIP_OUTLO_R, anatomy.LIP_INUP_R,
                      anatomy.LIP_INLO_R, anatomy.LIP_MID)
BROW_LANDMARKS = _both(anatomy.BROW_LOW_R, anatomy.BROW_UP_R)
EYE_LANDMARKS = _both(anatomy.EYE_RIM_R, anatomy.EYE_LIDUP_R, anatomy.EYE_LIDLO_R)

#: Slider tác động toàn mặt — không có cụm giải phẫu riêng, nên bao ảnh hưởng là cả khuôn mặt.
GLOBAL_KEYS = frozenset({"face_size", "feature_spacing", "symmetrize"})

# Những slider này đổi VỊ TRÍ/KÍCH THƯỚC của cả bộ phận, nên iris phải đi theo field.
#
# XẾP NHẦM MỘT KHOÁ Ở ĐÂY LÀ HỎNG THEO MỘT TRONG HAI KIỂU, cả hai đều IM LẶNG. Bỏ sót một thanh
# DỜI CẢ CON MẮT: `keep_for` nhân `_ramp(d_iris, 0.0, fh)` — bằng ĐÚNG 0 bên trong mống mắt —
# nên mí trượt trọn biên độ còn con ngươi đứng nguyên tại chỗ, tức MẮT BỊ XÉ. Ngược lại, đưa vào
# đây một thanh chỉ kéo KHOÉ thì con ngươi trôi theo mí ra thái dương, tức người mẫu BỊ LÉ.
# Không cổng nào bắt được kiểu thứ nhất: `test_reshape_regression` §1.5 xếp khoá vắng cả hai tập
# vào nhánh "giữ mống mắt đứng yên" (`iris_fixed ≤ 1e-4 px`) — khoá bỏ sót ĐẠT chính cái cổng đó.
#
# `eye_distance` TÁCH ĐÔI 04/08/2026. Để lại khoá cũ ở đây là để lại một khoá MỒ CÔI (`SPEC`
# không còn nó, `getattr(p, "eye_distance", 0.0)` luôn ra 0) trong khi hai khoá THẬT rơi vào
# đúng cái bẫy trên: mí trượt 0.035 IPD = 7.62 px (nửa xa) / 9.53 px (nửa gần) trên demo_train_36
# @2200, IPD 272.29 — con ngươi 0.00 px.
#
# `eye_position_l/_r` LÀ THANH MỚI và nó thuộc về ĐÂY, không thuộc `IRIS_CURVE_PINNED`: nó dời cả
# con mắt theo trục DỌC, khai 0.030 IPD, đo thật ở +100 là 6.53 px (nửa xa, `pose_gain` 0.80) và
# 8.17 px (nửa gần). Xếp nó sang nhóm PINNED thì vòng mống mắt thành line handle target 0 trong
# solver: mí lên 6.5 px, con ngươi ở lại — cùng vết xé, chỉ khác đường đi tới nó.
IRIS_MOVES = frozenset({
    "eye_symmetry",
    "eye_distance_l", "eye_distance_r",
    "eye_position_l", "eye_position_r",
    "midface_length", "feature_spacing", "face_size", "symmetrize",
})

# Nhóm Eyes dùng vòng iris đứng yên như một LINE HANDLE trong solver. Không được nhân thêm mask
# iris sau MLS: dải feather hard 0.06 IPD của mask cũ phủ gần hết khe mí và làm eye_height/width
# chỉ còn 35–40% biên độ giải phẫu. Line iris giữ hình tròn ngay ở NGUỒN hình học, nên mí được
# tự do dịch chuyển tới target mà không tạo đường gãy quanh con ngươi.
#
# HAI THANH KHOÉ (04/08/2026) NẰM Ở ĐÂY CHỨ KHÔNG Ở `IRIS_MOVES`: chúng kéo DÀI/NGẮN khe mi chứ
# không dời con mắt, nên mống mắt phải ĐỨNG — cho nó đi theo phép kéo khoé ngoài 0.035 IPD là kéo
# con ngươi ra phía thái dương, tức LÉ. Cái ghim đến từ `fixed_anchors=_mset(IRIS_RING_L, …)`
# trong `anatomy.SPEC`, không phải từ mask; có mặt ở đây là để mask iris sau MLS được NHẢ (qua
# `IRIS_MASK_RELEASED`), đúng lý do đã viết ở trên. Số cho thấy vì sao phải nhả: feather HARD là
# `max(0.06, 2.2·|d|)` = 0.066 IPD cho khoé trong và 0.077 IPD cho khoé ngoài, trong khi dải
# tròng trắng từ vành mống mắt tới khoé chỉ rộng 0.073–0.081 IPD (phía trong) — tức GẦN NHƯ MỌI
# pixel trên quãng đường thanh này làm việc nằm trên sườn dốc của mặt nạ, chỉ đúng tại khoé mới
# về 1.0. Đó là cùng một cơ chế đã dìm `eye_height`/`eye_width` còn 35–40% biên độ.
IRIS_CURVE_PINNED = frozenset({
    "eye_size_l", "eye_size_r", "eye_height_l", "eye_height_r",
    "eye_width_l", "eye_width_r", "eye_tilt_l", "eye_tilt_r",
    "eye_corner_in_l", "eye_corner_in_r",
    "eye_corner_out_l", "eye_corner_out_r",
})

# RỌ THỨ BA — THANH ĐƯỢC PHÉP PHÓNG/THU CHÍNH MỐNG MẮT (RS-01 «Eyeball Size» đợt 2, 19/09/2026).
#
# Hợp đồng của nó KHÁC cả hai rọ trên: mống mắt không đứng yên (rọ ngoài), không giữ nguyên CỠ
# (`IRIS_CURVE_PINNED`), không đi theo cả con mắt (`IRIS_MOVES`) — nó phải ĐỔI CỠ mà vẫn TRÒN, tức
# phần nhìn thấy của nó là một phép ĐỒNG DẠNG quanh tâm vòng mống mắt, còn bờ mi ĐỨNG YÊN.
#
# VÌ SAO PHẢI CÓ TÊN Ở ĐÂY dù đường production của thanh này KHÔNG đi qua `keep_for`: trước
# 19/09 nó vắng mọi rọ, nên `keep_for` nhân `_ramp(d_iris, 0, fh)` — bằng ĐÚNG 0 trong mống mắt
# — vào trường của chính thanh sinh ra để phóng mống mắt. Đo 19/09 trên 4 ảnh studio @1024: điểm
# điều khiển 1,078…1,087 %IPD → sau lưới MLS 0,868…1,064 → sau lớp HARD đó 0,133…0,186 %IPD, tức
# lớp này ăn 82–86 % biên độ, lưới thô chỉ ăn 2–20 %. Nay `reshape` dựng thanh này ở khổ đầy đủ
# bằng công thức (`reshape._eyeball_field`, không qua lưới, không qua `keep_for`), nhưng cái tên
# vẫn phải nằm đây vì BA người đọc khác dùng các tập này làm nguồn: `keep_for`/`hard` (ai gọi
# chúng cho khoá này phải thấy mống mắt được nhả, không phải bị ghim), thước corpus
# `bench/corpus/metrics.py` (`IRIS_SCALED` đọc thẳng tên này ⇒ chấm bằng thước ĐỒNG DẠNG thay vì
# «đứng yên»), và bộ kiểm `test_reshape_regression` §1.5 (rọ riêng: đồng dạng + mắt kia đứng yên).
IRIS_SCALES = frozenset({"eyeball_size_l", "eyeball_size_r"})
IRIS_MASK_RELEASED = IRIS_MOVES | IRIS_CURVE_PINNED | IRIS_SCALES

# XOÁ 26/08/2026 — bí danh `IRIS_FOLLOWS = IRIS_MASK_RELEASED`. Chú thích của nó khai «giữ cho
# code chẩn đoán bên ngoài», và lời khai ấy đã hết đúng: quét `engine/**` (kể cả `tests/` và
# `bench/`), `app/src/**`, rồi cả cây `~/Documents` `~/Desktop` `~/Downloads` — 0 tham chiếu,
# và `git log -S` cho thấy nó chưa từng có người đọc kể từ commit khởi tạo. Mọi chỗ dùng thật
# đều gọi thẳng `IRIS_MASK_RELEASED` (`reshape`, `bench/corpus/metrics.py`).
# So chiếu để đợt sau đừng dọn nhầm: `TEETH_FOLLOWS` ngay dưới TRÔNG y hệt nhưng SỐNG THẬT.

TEETH_FOLLOWS = frozenset({
    "mouth_position", "lower_face_length", "feature_spacing", "face_size", "symmetrize",
})

#: Ngưỡng "slider này SỞ HỮU bộ phận đó". 12% số điểm của bộ phận là đủ: một slider chỉ vô tình
#: quét qua vài điểm rìa thì không vượt được, còn slider thật sự nắn bộ phận đó thì vượt xa.
OWN_THRESHOLD = 0.12


def owns(slider_key: str, part: frozenset) -> bool:
    """
    Slider có SỞ HỮU một bộ phận không — tức có được phép làm bộ phận đó biến dạng theo.

    Suy từ `anatomy.SLIDER_LANDMARKS`, không phải từ tên slider. Tên thì người viết đặt, còn tập
    landmark thì được kiểm bằng hình. Ví dụ `lower_face_length` chứa toàn bộ môi dù tên không có
    chữ "mouth" — và đó chính là lý do phiên bản dùng danh sách tay bị fold-over.
    """
    idx = anatomy.SLIDER_LANDMARKS.get(slider_key)
    if not idx or not part:
        return False
    return len(part.intersection(int(i) for i in idx)) / len(part) >= OWN_THRESHOLD


# =================================================================================================
# Chữ ký & cache
# =================================================================================================


def _content_sig(bgr: np.ndarray) -> bytes:
    """
    Chữ ký NỘI DUNG dự phòng khi người gọi không đưa `revision`.

    Lấy mẫu thưa chứ không băm cả ảnh: băm 45 MP tốn ~130 ms mỗi khung, tức phá đúng thứ mà cache
    sinh ra để giữ. Bước 11 là số nguyên tố — bước chẵn có thể trùng chu kỳ của hoa văn vải hoặc
    của lưới cảm biến, và khi đó hai ảnh khác nhau ra cùng một mẫu.
    """
    a = np.ascontiguousarray(bgr[::11, ::11])
    h = hashlib.blake2b(a.tobytes(), digest_size=16)
    h.update(repr((bgr.shape, bgr.dtype.str)).encode())
    return h.digest()


def _face_sig(face) -> bytes:
    """Chữ ký khuôn mặt. `id()` không dùng được: địa chỉ vừa thu hồi được cấp lại ngay."""
    h = hashlib.blake2b(digest_size=16)
    for a in (face.pts, face.oval):
        h.update(np.ascontiguousarray(np.asarray(a, np.float32)).tobytes())
    h.update(repr((float(face.ipd), float(face.roll), float(face.yaw))).encode())
    return h.digest()


class _Slots:
    """
    Ô nhớ giữ VÀI mục gần nhất, cũ nhất bị đá ra trước. Xem bản song sinh ở `reshape._Slots`.

    Mọi mặt phẳng trong đây sống ở LƯỚI CỐ ĐỊNH (512 cho trường bảo vệ, 1024 cho nguồn phân
    vùng), nên một mục tốn như nhau dù ảnh là 1600px hay 45 MP — không có bẫy RAM theo khổ ảnh
    như ở `reshape`, và trần ô là một con số thẳng.
    """

    __slots__ = ("_items", "_limit")

    def __init__(self, limit: int) -> None:
        self._items: list = []
        self._limit = int(limit)

    def get(self, key):
        for i, (k, v) in enumerate(self._items):
            if k == key:
                if i != len(self._items) - 1:
                    self._items.append(self._items.pop(i))
                return v
        return None

    def put(self, key, value) -> None:
        for i, (k, _) in enumerate(self._items):
            if k == key:
                self._items.pop(i)
                break
        self._items.append((key, value))
        while len(self._items) > max(1, self._limit):
            self._items.pop(0)

    def clear(self) -> None:
        self._items.clear()


#: VÀI Ô, không phải một. Mỗi mục giữ các mặt phẳng ở lưới cố định (~1.4 MB) cộng tham chiếu tới
#: hai `FaceField`/`SkinField` (2 + 22 MB) — nên "vài" ở đây là vài chục MB, không phải vài GB.
#:
#: VÌ SAO PHẢI HƠN MỘT. Khoá của `_FIELD_MEMO` gồm CHỮ KÝ KHUÔN MẶT. Ảnh có hai người thì
#: `pipeline` gọi bước bóp mặt một lần cho mỗi mặt, hai lời gọi liên tiếp khoá khác nhau, nên
#: một ô duy nhất bị đá ra ở CẢ HAI lượt, ở MỌI khung — kể cả khi người dùng chỉ kéo thanh màu
#: và trường bảo vệ không hề đổi. Đo được ở 1600px: một mặt 249 ms/khung, hai mặt 1814 ms.
#: 4 ô che được ảnh gia đình bốn người; `_SRC_MEMO` khoá theo ẢNH nên 2 ô là đủ (nó chỉ trượt
#: khi duyệt lô ảnh, và lúc đó ảnh trước không quay lại nữa).
_SRC_MEMO = _Slots(2)
_FIELD_MEMO = _Slots(4)


def reset() -> None:
    """Xoá cache. Dùng trong test, và khi người gọi biết chắc ảnh nguồn đã đổi."""
    _SRC_MEMO.clear()
    _FIELD_MEMO.clear()


# =================================================================================================
# Tiện ích lưới
# =================================================================================================


def _work_shape(shape: tuple[int, int]) -> tuple[int, int]:
    h, w = int(shape[0]), int(shape[1])
    s = WORK_LONG_EDGE / max(h, w, 1)
    if s >= 1.0:
        return h, w
    return max(1, int(round(h * s))), max(1, int(round(w * s)))


def _smoothstep(x) -> np.ndarray:
    x = np.clip(x, 0.0, 1.0)
    return (x * x * (3.0 - 2.0 * x)).astype(np.float32)


def _to_work(plane: np.ndarray, wh: tuple[int, int]) -> np.ndarray:
    """Đưa một mặt phẳng xác suất về lưới làm việc. Luôn LINEAR: trường trơn, không phải nhãn."""
    h, w = wh
    p = np.asarray(plane, np.float32)
    if p.shape[:2] == (h, w):
        return p
    return cv2.resize(p, (w, h), interpolation=cv2.INTER_LINEAR)


def _dist_outside(core_bin: np.ndarray, ipd_w: float, guard_cells: float = 0.0) -> np.ndarray:
    """
    Khoảng cách (IPD) từ mỗi pixel tới LÕI của một vùng; 0 bên trong lõi.

    `guard_cells` nở lõi thêm bấy nhiêu ô lưới TRƯỚC khi đo — xem `HARD_GUARD_CELLS`.
    Vùng rỗng trả `inf` để mọi hàm dốc phía sau tự cho ra "không bảo vệ", thay vì phải kiểm None.
    """
    if not core_bin.any():
        return np.full(core_bin.shape, np.inf, np.float32)
    # MASK_PRECISE chứ không phải mask 3×3. Mask 3×3 là xấp xỉ chamfer với sai số ~2% và có TRỤC
    # ƯU TIÊN theo 8 hướng; trên một tập landmark thưa (bao ảnh hưởng của slider) sai số đó hiện
    # ra thành các gai hình sao ở mép mask — nhìn thấy được trong PNG xuất ra. Ở lưới 512 phép
    # chính xác tốn thêm chưa tới 1 ms.
    d = cv2.distanceTransform(1 - core_bin.astype(np.uint8), cv2.DIST_L2,
                              cv2.DIST_MASK_PRECISE).astype(np.float32)
    if guard_cells > 0:
        d = np.maximum(d - guard_cells, 0.0)
    return d / max(ipd_w, 1e-6)


def _ramp(dist: np.ndarray, floor: float, feather: float) -> np.ndarray:
    """`floor` ở trong lõi (dist = 0), lên 1 mượt sau `feather` IPD. Đây là mọi lớp SOFT và HARD."""
    t = _smoothstep(dist / max(feather, 1e-6))
    return (floor + (1.0 - floor) * t).astype(np.float32)


def _soften(plane: np.ndarray, ipd_w: float, feather: float) -> np.ndarray:
    """
    Giới hạn ĐỘ DỐC của một mặt phẳng KHÔNG dựng từ khoảng cách (tin cậy, nền theo phân vùng).

    Các lớp khác đi qua `_ramp` nên độ dốc bị chặn theo cấu tạo. Hai lớp này thì lấy thẳng hậu
    nghiệm của model, và hậu nghiệm chuyển 0→1 trong vài ô lưới. Đo được hậu quả: khi đổi công
    thức tin cậy sang "tích bão hoà" mà chưa làm mượt, fold-over do mặt nạ sinh ra nhảy từ 0 lên
    2532 px và tỉ số đường gãy từ 1.22 lên 4.63. Cùng một nguyên nhân số học với mục fold-over ở
    đầu file — chỉ khác là bậc thang nằm trong mặt nạ tin cậy chứ trong mặt nạ mống mắt.

    Kernel = 2·feather·IPD + 1 để σ ≈ 0.3·feather·IPD, tức độ dốc lớn nhất ≈ 1.33/(feather·IPD).
    Với `feather = FOLD_SAFETY · |d| = 2.2·|d|` thì |d|·độ_dốc ≈ 0.60 < 1 — còn dư biên.
    """
    k = int(round(2.0 * max(feather, 1e-6) * max(ipd_w, 1e-6))) | 1
    if k <= 1:
        return plane
    return cv2.GaussianBlur(plane, (k, k), 0, borderType=cv2.BORDER_REPLICATE)


# =================================================================================================
# Nguồn: hai model, chạy một lần cho mỗi revision
# =================================================================================================


@dataclass(frozen=True)
class Sources:
    """
    Kết quả thô của hai bộ phân vùng, ở LƯỚI RIÊNG của từng model.

    `skin`  = `segment.SkinField`  — lớp DUY NHẤT có TÓC.
    `parse` = `faceparse.FaceField` — 8 lớp, có RĂNG/MÀY/MẮT/MÔI, KHÔNG có tóc.

    Cả hai có thể `None`: thiếu model, ảnh lạ, model đổi API. Không cái nào được phép ném lỗi lên
    tới đây — mất một nguồn thì mặt nạ lùi về hình học, suy giảm chứ không hỏng.
    """

    skin: object | None
    parse: object | None

    @property
    def has_hair(self) -> bool:
        return self.skin is not None

    @property
    def has_parts(self) -> bool:
        return self.parse is not None


def sources(bgr: np.ndarray, *, revision=None, parse=None) -> Sources:
    """
    Hai model, MỘT lần cho mỗi revision. Đo trên máy dev: MediaPipe 140–150 ms, EasyPortrait
    418–701 ms.

    `parse` cho phép truyền lại `MaskCache.parse` đã có sẵn, và người tích hợp NÊN luôn truyền:
    chạy lại EasyPortrait là khoản đắt nhất trong cả chuỗi, còn `MaskCache` thì đã trả tiền rồi.
    """
    h0, w0 = bgr.shape[:2]
    can_reuse_parse = max(h0, w0) == SOURCE_LONG_EDGE
    if max(h0, w0) != SOURCE_LONG_EDGE:
        scale = SOURCE_LONG_EDGE / max(h0, w0, 1)
        bgr = cv2.resize(
            bgr,
            (max(2, round(w0 * scale)), max(2, round(h0 * scale))),
            interpolation=cv2.INTER_AREA if scale < 1.0 else cv2.INTER_CUBIC,
        )
    key = revision if revision is not None else _content_sig(bgr)
    got = _SRC_MEMO.get(key)
    if got is not None:
        if parse is not None and got.parse is None:
            got = Sources(skin=got.skin, parse=parse)
            _SRC_MEMO.put(key, got)
        return got

    try:
        from . import segment
        sk = segment.segment(bgr)
    except Exception:
        sk = None

    # `parse` dựng trên raster trước chuẩn hoá không còn cùng hệ lấy mẫu; dùng lại nó chính là
    # nguồn lệch preview/export. Chỉ reuse khi người gọi vốn đã ở đúng khổ canonical.
    pa = parse if can_reuse_parse else None
    if pa is None:
        try:
            from . import faceparse
            pa = faceparse.parse(bgr)
        except Exception:
            pa = None

    out = Sources(skin=sk, parse=pa)
    _SRC_MEMO.put(key, out)
    return out


# =================================================================================================
# Trường bảo vệ — KHOẢNG CÁCH ở lưới làm việc; phụ thuộc ẢNH + KHUÔN MẶT, KHÔNG phụ thuộc slider
# =================================================================================================


@dataclass
class ProtectField:
    """
    Toàn bộ phần ĐẮT của việc bảo vệ, tính xong một lần, không phụ thuộc giá trị slider nào.

    GIỮ KHOẢNG CÁCH CHỨ KHÔNG GIỮ TRỌNG SỐ. Đây là khác biệt quan trọng so với bản đầu: bề rộng
    chuyển tiếp phải NỚI THEO BIÊN ĐỘ ĐANG KÉO để không sinh fold-over (xem đầu file), nên nếu
    cache sẵn trọng số thì mỗi lần đổi biên độ phải dựng lại distanceTransform. Cache khoảng cách
    thì đổi feather chỉ còn vài phép elementwise trên lưới 512 — đo được 0.6 ms.
    """

    shape: tuple[int, int]          # khổ của người gọi
    wh: tuple[int, int]             # khổ lưới làm việc
    ipd_w: float                    # IPD tính bằng pixel LƯỚI LÀM VIỆC
    scale: float                    # khổ gốc → lưới làm việc
    face: object

    u: np.ndarray                   # toạ độ mặt-chuẩn ở lưới làm việc
    v: np.ndarray
    d_out: np.ndarray               # khoảng cách RA NGOÀI viền mặt, IPD (0 ở trong)
    d_in: np.ndarray                # khoảng cách VÀO TRONG viền mặt, IPD (0 ở ngoài)

    d_iris: np.ndarray              # HARD
    d_teeth: np.ndarray             # HARD
    d_hair: np.ndarray              # CHỈ ĐỂ ĐO (lớp bảo vệ tóc đã gỡ 03/08/2026)
    d_neck: np.ndarray
    d_ear: np.ndarray
    d_brow: np.ndarray
    d_lash: np.ndarray
    d_cavity: np.ndarray

    seg_bg: np.ndarray              # xác suất "không phải người", đã chặn ở trong viền mặt
    conf: np.ndarray                # CONFIDENCE-WEIGHTED, đã gộp cả tự-che theo yaw

    has_hair: bool
    has_parts: bool

    #: Khoảng cách ra NGOÀI vật cầm HARD (lớp `others` của selfie_multiclass), IPD, lưới làm
    #: việc. None = model không có mặt phẳng others hoặc ảnh không có vật đủ lớn.
    #:
    #: VÌ SAO KHÔNG GẮN VÀO `keep_for`: bề rộng dải quanh vật phải chọn bằng VÒNG KÍN theo
    #: det_min@900 trên trường ĐÃ nhân (mọi hằng số tĩnh đã đo đều sinh fold: 0.15 IPD → 285,
    #: k=2.2·|d|mép → 165 trên demo_train_7 — `engine/bench/OCCLUSION-AWARE-RESHAPE.md` §1.2), mà vòng kín thì
    #: cần trường của NHÓM slider — thứ chỉ `reshape._grouped_protected_displacement` có. Ở đây
    #: chỉ giữ nguyên liệu bất biến theo slider: mask vật + khoảng cách.
    #:
    #: VÌ SAO KHÔNG BỊ CHẶN THEO OVAL (đây là phép "mở khoá miền" 31/07): lớp `conf` cũ nhân
    #: `smoothstep(d_in/0.10)` — d_in là khoảng cách VÀO TRONG oval nên NGOÀI oval conf ≡ 1.00,
    #: trong khi sản phẩm/tay cầm nằm đúng dải 0–0.45 IPD NGOÀI viền (vùng chết đo được trên
    #: demo_train_7/3/42: vật dịch 0.029–0.075 IPD ở mức trần). `others` đo trên toàn khung,
    #: không có d_in — vật trong hay ngoài oval đều bắt.
    d_occl: np.ndarray | None = None

    _env_cache: dict = _dc_field(default_factory=dict, repr=False)
    _keep_cache: dict = _dc_field(default_factory=dict, repr=False)
    _cov_cache: dict = _dc_field(default_factory=dict, repr=False)

    def _remember_keep(self, key, value):
        # Slider feather varies every drag frame. Keeping every past amplitude grows RAM
        # throughout an editing session, despite the outer field cache having only four slots.
        # Sixteen fixed-grid masks per field; no full-resolution buffers or pixel changes.
        self._keep_cache.pop(key, None)
        self._keep_cache[key] = value
        while len(self._keep_cache) > 16:
            self._keep_cache.pop(next(iter(self._keep_cache)))
        return value

    # -- bao ảnh hưởng riêng của slider ---------------------------------------------------------

    def envelope(self, key: str) -> np.ndarray:
        """
        Bao ảnh hưởng RIÊNG của một slider, ở lưới làm việc.

        Dựng từ khoảng cách tới CHÍNH những landmark mà `anatomy.SLIDER_LANDMARKS` gán cho slider.
        Đây là thứ thay cho "tăng một bán kính MLS chung": mỗi slider có miền riêng, nên siết
        `temple_l` không đụng gì tới `chin_length`.

        Khoá lạ, hoặc slider toàn cục → cả khuôn mặt, vì đó đúng là miền của nó.
        """
        got = self._env_cache.get(key)
        if got is not None:
            return got
        idx = anatomy.SLIDER_LANDMARKS.get(key)
        pts = self.face.pts if (idx is None or key in GLOBAL_KEYS) else self.face.pts[idx]
        h, w = self.wh
        seed = np.zeros((h, w), np.uint8)
        xy = np.round(np.asarray(pts, np.float32) * self.scale).astype(np.int32)
        seed[np.clip(xy[:, 1], 0, h - 1), np.clip(xy[:, 0], 0, w - 1)] = 1
        d = _dist_outside(seed, self.ipd_w)
        env = 1.0 - _ramp(np.maximum(d - ENV_CORE, 0.0), 0.0, ENV_FEATHER)
        env = env.astype(np.float32)
        self._env_cache[key] = env
        return env

    # -- các lớp bảo vệ -------------------------------------------------------------------------

    def feathers(self, disp_ipd: float) -> tuple[float, float]:
        """
        (feather HARD, feather SOFT) đủ rộng để biên độ `disp_ipd` không sinh nếp gấp.

        Xem mục fold-over ở đầu file: điều kiện là L > 1.5·|d|; ở đây dùng `FOLD_SAFETY` = 2.2.
        """
        need = float(FOLD_SAFETY) * max(float(disp_ipd), 0.0)
        return (float(np.clip(max(HARD_FEATHER, need), 0.0, FEATHER_MAX)),
                float(np.clip(max(SOFT_FEATHER, need), 0.0, FEATHER_MAX)))

    def keep_for(self, key: str, disp_ipd: float = DEFAULT_DISP_IPD) -> np.ndarray:
        """
        Tích của mọi lớp bảo vệ cho một slider, ở lưới làm việc, CHƯA nhân bao ảnh hưởng.

        Nhân chứ không lấy `min`: hai lớp cùng phủ một pixel là hai lý do ĐỘC LẬP để không tin
        pixel đó (ví dụ tóc phủ lên chỗ bị bàn tay che). `min` bỏ mất lý do thứ hai.
        """
        fh, fs = self.feathers(disp_ipd)
        ck = (key, round(fh, 4), round(fs, 4))
        got = self._keep_cache.pop(ck, None)
        if got is not None:
            self._keep_cache[ck] = got
            return got

        # ── SLIDER TOÀN CỤC KHÔNG ĂN CÁC LỚP SOFT CỤC BỘ ────────────────────────────────────
        # Các lớp SOFT (khoang miệng, cổ, tai, mày, mi) sinh ra để chặn FOLD CỤC BỘ khi một
        # slider kéo mạnh một vùng nhỏ. `face_size` thì ngược hẳn: nó là phép giãn ĐỀU quanh
        # trọng tâm, Jacobian là hằng số, KHÔNG THỂ fold — nên với nó các sàn đó không mua được
        # gì mà bán mất TỈ LỆ khuôn mặt.
        # Đo trước khi sửa (mục tiêu phóng 0.920 ở face_size −100): viền 0.9415 · mống mắt
        # 0.9699 · mũi 0.9287 · miệng 0.9691. Tức mặt gọn lại còn mắt-miệng gần như đứng yên —
        # ra đúng cái "mặt búp bê" mà người xem thấy sai nhưng không gọi được tên.
        # Nền và hai lớp HARD (mống mắt, răng) VẪN giữ: nền phải đứng yên, còn hai lớp HARD giữ
        # HÌNH chứ không giữ tỉ lệ, nên chúng không gây méo tỉ lệ.
        soft_local = key not in GLOBAL_KEYS

        k = np.ones_like(self.d_iris, np.float32)
        if key not in IRIS_MASK_RELEASED:
            k *= _ramp(self.d_iris, 0.0, fh)                  # HARD: giữ HÌNH mống mắt
        if key not in TEETH_FOLLOWS:
            k *= _ramp(self.d_teeth, 0.0, fh)                 # HARD: giữ HÌNH răng
        if soft_local and not owns(key, LIP_LANDMARKS):
            k *= _ramp(self.d_cavity, CAVITY_FLOOR, fs)       # SOFT: khoang miệng
        # HARD ở xa + SOFT theo phân vùng: nền. `seg_bg` và `conf` lấy thẳng từ hậu nghiệm của
        # model nên phải làm mượt theo cùng ngân sách feather — xem `_soften`.
        # Vùng làm việc của Forehead Height chỉ cần tới hairline/bangs, không cần halo rộng
        # quanh cả đầu như slider hàm. Thu riêng dải hình học này để phông từ 0.45 IPD trở ra
        # không cong theo tóc; lõi tới 0.22 IPD vẫn tự do nên biên độ ở trán không đổi.
        geo_in, geo_out = (
            (0.22, 0.52) if key == "forehead_height"
            else (BG_FADE_IN, BG_FADE_OUT)
        )
        geo = _smoothstep((geo_out - self.d_out) / (geo_out - geo_in))
        # Forehead Height sở hữu hairline/bangs nhưng không sở hữu phông ngay phía trên tóc.
        # Sàn 0.25 chung từng để phông nhận 3.6–5.2% IPD trong khi tóc di chuyển đúng 14% IPD.
        # Hạ RIÊNG nền của slider này; feather vẫn giữ nguyên nên không sinh một mép cứng.
        bg_floor = 0.10 if key == "forehead_height" else BG_SEG_FLOOR
        bg = geo * (1.0 - (1.0 - bg_floor) * _soften(self.seg_bg, self.ipd_w, fs))

        # ═══ THANH TOÀN CỤC: TRONG MẶT PHẲNG GƯƠNG MẶT, KEEP PHẢI BẰNG ĐÚNG 1,0 ═══════════════
        #
        # Lệnh Đại ca 04/08 sau khi so hai clip Face Size với Evoto: *"bỏ hard protection cho
        # iris, teeth và mouth cavity để toàn bộ ngũ quan đi theo cùng similarity transform. Chỉ
        # giữ protection cho vùng ngoài facial plane như tóc, tai, cổ, tay, sản phẩm và background."*
        #
        # VÌ SAO ĐÂY LÀ CHỖ HỎNG. `_face_scale_grid` sinh một phép ĐỒNG DẠNG hoàn hảo — mọi bán
        # kính nhân cùng một hệ số, mọi tỉ lệ giữ nguyên theo dựng. Rồi dòng dưới nhân nó với một
        # mặt nạ BIẾN THIÊN THEO VỊ TRÍ. Nhân một trường đồng dạng với một hệ số đổi theo chỗ thì
        # nó THÔI LÀ ĐỒNG DẠNG — và chỗ nó thôi đồng dạng đúng là chỗ có mặt nạ: mắt và miệng.
        #
        # Đo trên demo_train_36, lệch khỏi phép đồng dạng lý tưởng (đo thẳng trên trường, không
        # qua bộ dò landmark nên không có nhiễu của bộ dò):
        #     trung vị 7,5% · p95 25,9%
        #     mống mắt 16,8% · mi mắt 13,8% · viền mặt 12,1% · môi 5,5% · mũi 3,1%
        # và MỌI vùng đều giao THIẾU — viền mặt đi 16,8 px trong khi phải đi 19,2 px.
        #
        # Bốn lớp đang nhân vào, và cả bốn đều sai đề với một thanh phóng CẢ khuôn mặt:
        #   · mống mắt HARD — `_ramp(d_iris, 0.0, fh)` bằng ĐÚNG 0 ở lõi mống mắt. Phóng mặt mà
        #     con ngươi đứng yên thì không phải "giữ hình", đó là đổi tỉ lệ khuôn mặt.
        #   · răng HARD — cùng lý do.
        #   · khoang miệng SOFT — đã miễn từ trước qua `soft_local`.
        #   · `conf` — độ tin cậy của segmentation, biến thiên khắp mặt theo độ sáng da. Đây là
        #     lớp âm thầm nhất: nó không bằng 0 ở đâu cả nên không ai nghi, nhưng nó làm hai bên
        #     mặt nhận hai hệ số khác nhau (đã có tiền lệ đo được: cùng góc quay 8° cho 17px vs
        #     23px trên hai bên mày).
        #
        # Ghi chú cũ ở đây từng biện hộ rằng hai lớp HARD "giữ HÌNH chứ không giữ tỉ lệ, nên
        # chúng không gây méo tỉ lệ". Lập luận đó SAI, và bảng số trên là bằng chứng.
        #
        # Nền và vật cầm VẪN GIỮ: `bg` chặn phông, còn `_occlusion_keep` chạy sau ở `reshape` lo
        # bàn tay và vật. Đó đúng là "vùng ngoài facial plane" trong lệnh.
        # CHỈ `face_size`, không phải cả `GLOBAL_KEYS`. Bản đầu em mở cho cả ba khoá toàn cục và
        # đó là nới quá tay: lệnh nói rõ «VỚI FACE SIZE». Hai khoá kia không phải phép đồng dạng —
        # `feature_spacing` dời từng cụm ngũ quan ra xa nhau, `symmetrize` áp hai phép khác nhau
        # cho hai nửa mặt. Cả hai ĐỀU có thể bóp con ngươi thành bầu dục, nên chúng vẫn cần đúng
        # những lớp HARD mà `face_size` không cần. Một dòng điều kiện rộng hơn đề bài là một thay
        # đổi hành vi mà không ai yêu cầu và không ai đo.
        if key == "face_size":
            k = bg.astype(np.float32)
            return self._remember_keep(ck, k)

        k *= bg
        # LỚP TÓC ĐÃ GỠ 03/08/2026 — đây từng là dòng `k *= hair_ramp`.
        #
        # Nó là lớp bảo vệ DUY NHẤT có mép chạy cắt ngang chính đường viền mặt, và đó là điều
        # khiến nó khác mọi lớp còn lại: cổ/tai/mày/mi nằm CẠNH vùng làm việc của slider, còn
        # tóc nằm ĐÈ LÊN nó. Hệ quả không phải "slider yếu đi" — mà là hai knot viền cạnh nhau
        # nhận biên độ chênh sáu lần, tức viền gãy khúc. Số đo ở khối `NECK_FLOOR`.
        #
        # Lịch sử của riêng nhánh chân mày, giữ lại vì nó là bằng chứng cho luật "đừng sửa lớp
        # bảo vệ bằng cách khoét lỗ": segmenter thường gộp một bên mày vào lớp hair và bỏ bên
        # kia, nên nhân hair mask từng làm `brow_tilt` lệch trái/phải 24–45%; nhưng BỎ HẲN lớp
        # hair cho owner của brow (bản 30/07) lại quá tay — tóc mái XA mày cũng mất bảo vệ, đo
        # được `brow_height_r` đẩy hair_peak_ipd_med trong corpus từ 0.0236 lên 0.1454 (6.2×).
        # Bản cuối trước khi gỡ là thoả hiệp `max(hair_ramp, envelope)`. Nay cả ba đều là quá
        # khứ: không còn lớp tóc thì không còn gì để khoét.
        if soft_local:
            k *= _ramp(self.d_neck, NECK_FLOOR, fs)           # SOFT: cổ
            k *= _ramp(self.d_ear, EAR_FLOOR, fs)             # SOFT: tai
            if not owns(key, BROW_LANDMARKS):
                k *= _ramp(self.d_brow, BROW_FLOOR, fs)       # SOFT: chân mày
            if not owns(key, EYE_LANDMARKS):
                k *= _ramp(self.d_lash, LASH_FLOOR, fs)       # SOFT: lông mi
        # Cùng lý do với hair: confidence của segmentation không có quyền tắt một feature đã
        # được face mesh định vị rõ. Trên da tối, confidence một bên mày thấp từng làm cùng góc
        # quay 8° cho biên độ 17px vs 23px. Cage line của eyebrow là ranh giới an toàn ở đây.
        if not owns(key, BROW_LANDMARKS):
            k *= _soften(self.conf, self.ipd_w, fs)           # CONFIDENCE

        k = k.astype(np.float32)
        return self._remember_keep(ck, k)

    def hair_coverage(self, key: str) -> float:
        """
        Tỉ lệ landmark của slider nằm TRONG mask tóc, đo trên chính tấm ảnh này.

        THƯỚC ĐO, KHÔNG PHẢI ĐẦU VÀO: từ 03/08/2026 không lớp bảo vệ nào đọc nó nữa. Giữ lại vì
        nó là con số duy nhất trả lời được "vì sao ảnh này tóc trượt nhiều thế" — 0.91 ở
        `temple_l` nghĩa là thái dương của người mẫu này gần như nằm trọn dưới tóc, và tóc đi
        theo là hệ quả bắt buộc chứ không phải lỗi mới.
        """
        got = self._cov_cache.get(key)
        if got is not None:
            return got
        idx = anatomy.SLIDER_LANDMARKS.get(key)
        if not idx or key in GLOBAL_KEYS:
            cov = 0.0
        else:
            h, w = self.wh
            xy = np.round(np.asarray(self.face.pts[idx], np.float32) * self.scale).astype(np.int32)
            ys = np.clip(xy[:, 1], 0, h - 1)
            xs = np.clip(xy[:, 0], 0, w - 1)
            cov = float((self.d_hair[ys, xs] <= 0.0).mean())
        self._cov_cache[key] = cov
        return cov

    def hard(self, key: str, disp_ipd: float = DEFAULT_DISP_IPD) -> np.ndarray:
        """
        CHỈ các lớp HARD (mống mắt, răng), ở khổ người gọi.

        Dùng làm `pin` cho `unfold()`: phép gỡ nếp gấp là một phép blur, và blur thì không biết gì
        về bộ phận nào phải đứng yên. Slider placement/global cho iris/răng đi theo nguyên khối;
        các slider tạo hình vẫn ghim như cũ.
        """
        fh, _ = self.feathers(disp_ipd)
        k = np.ones_like(self.d_iris, np.float32)
        if key not in IRIS_MASK_RELEASED:
            k *= _ramp(self.d_iris, 0.0, fh)
        if key not in TEETH_FOLLOWS:
            k *= _ramp(self.d_teeth, 0.0, fh)
        h, w = self.shape
        if (h, w) != self.wh:
            k = cv2.resize(k, (w, h), interpolation=cv2.INTER_LINEAR)
        return np.clip(k, 0.0, 1.0).astype(np.float32)

    def work_weights(self, key: str, disp_ipd: float = DEFAULT_DISP_IPD) -> np.ndarray:
        """
        Trọng số ở LƯỚI LÀM VIỆC (512), chưa phóng lên khổ ảnh.

        ĐÂY LÀ ĐƯỜNG NÊN DÙNG KHI EXPORT. `weights()` phải phóng một mặt phẳng float32 cỡ ảnh cho
        MỖI slider: đo ở 44.8 MP là 133 ms một slider, tức 1.3 giây cho mười slider, và toàn bộ
        thời gian đó là `cv2.resize` chứ không phải phép tính nào có ích. Nhân trọng số vào trường
        dịch chuyển khi nó CÒN Ở LƯỚI THÔ rồi mới phóng một lần thì chi phí thành O(1) theo số
        slider. Xem công thức ở docstring của `weights()`.
        """
        return (self.keep_for(key, disp_ipd) * self.envelope(key)).astype(np.float32)

    def weights(self, key: str, disp_ipd: float = DEFAULT_DISP_IPD) -> np.ndarray:
        """Trọng số cuối cùng ở KHỔ NGƯỜI GỌI — thứ `warp()` nhân vào trường dịch chuyển."""
        w_work = self.work_weights(key, disp_ipd)
        h, w = self.shape
        out = (w_work.copy() if (h, w) == self.wh
               else cv2.resize(w_work, (w, h), interpolation=cv2.INTER_LINEAR))
        # Nội suy song tuyến tính có thể vọt lố vài phần triệu; kẹp để hợp đồng 0..1 là thật.
        return np.clip(out, 0.0, 1.0, out=out)


# =================================================================================================
# Dựng trường
# =================================================================================================


def _canonical_grid_work(wh, face, scale):
    """
    Lưới mặt-chuẩn ở lưới làm việc.

    Viết thẳng phép quay thay vì gọi `face.to_canonical` để khỏi cấp phát mảng trung gian (H·W, 2)
    — ở lưới 512 thì nhỏ, nhưng giữ cùng một kiểu với `masks.canonical_grid` để hai chỗ không
    trôi khỏi nhau khi ai đó sửa quy ước.
    """
    h, w = wh
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    cx, cy = np.asarray(face.center, np.float32) * scale
    dx, dy = xs - cx, ys - cy
    c, s = np.float32(np.cos(-face.roll)), np.float32(np.sin(-face.roll))
    inv = np.float32(1.0 / max(float(face.ipd) * scale, 1e-6))
    return (dx * c - dy * s) * inv, (dx * s + dy * c) * inv


def _poly_mask(wh, pts, scale) -> np.ndarray:
    h, w = wh
    m = np.zeros((h, w), np.float32)
    if pts is None or len(np.asarray(pts)) < 3:
        return m
    cv2.fillPoly(m, [np.round(np.asarray(pts, np.float32) * scale).astype(np.int32)], 1.0)
    return m


def field(bgr: np.ndarray, face, t, *, revision=None, parse=None) -> ProtectField:
    """
    Dựng (hoặc lấy lại từ cache) toàn bộ trường bảo vệ cho một ẢNH + KHUÔN MẶT.

    Phụ thuộc: ảnh nguồn, khuôn mặt được chọn, khổ ảnh, và bảng tuning ở đúng trường nó thật sự
    đọc (`protect_iris`). KHÔNG phụ thuộc slider — đó là điều kiện để kéo slider rẻ.
    """
    shape = (int(bgr.shape[0]), int(bgr.shape[1]))
    key = (revision if revision is not None else _content_sig(bgr),
           _face_sig(face), shape, float(getattr(t, "protect_iris", 1.15)))
    hit = _FIELD_MEMO.get(key)
    if hit is not None:
        return hit

    src = sources(bgr, revision=revision, parse=parse)
    wh = _work_shape(shape)
    scale = wh[1] / max(shape[1], 1)
    ipd_w = max(float(face.ipd) * scale, 1e-6)
    h, w = wh

    u, v = _canonical_grid_work(wh, face, scale)

    inside = np.zeros(wh, np.uint8)
    cv2.fillPoly(inside, [np.round(np.asarray(face.oval, np.float32) * scale).astype(np.int32)], 1)
    d_out = cv2.distanceTransform(1 - inside, cv2.DIST_L2,
                                  cv2.DIST_MASK_PRECISE).astype(np.float32) / ipd_w
    d_in = cv2.distanceTransform(inside, cv2.DIST_L2,
                                 cv2.DIST_MASK_PRECISE).astype(np.float32) / ipd_w

    # ── nguồn phân vùng, đưa hết về lưới làm việc ───────────────────────────────────────────
    if src.has_hair:
        hair = _to_work(src.skin.hair, wh)
        seg_face = _to_work(src.skin.face, wh)
        seg_body = _to_work(src.skin.body, wh)
    else:
        # Không có bộ phân vùng: tóc phải suy từ hình học. Trên đầu và ngoài viền mặt là chỗ tóc
        # nằm ở đại đa số chân dung — thô, nhưng thà thô còn hơn không bảo vệ gì.
        hair = ((d_out > 0.02) & (v < -0.25)).astype(np.float32)
        seg_face = inside.astype(np.float32)
        seg_body = np.zeros(wh, np.float32)

    if src.has_parts:
        from . import faceparse
        pf = src.parse
        tbl = pf.side_map(face)
        teeth = _to_work(pf.plane(faceparse.TEETH), wh)
        lips = _to_work(pf.plane(faceparse.LIPS), wh)
        brow = _to_work(pf.plane(tbl["brow_l"], tbl["brow_r"]), wh)
        eyes = _to_work(pf.plane(tbl["eye_l"], tbl["eye_r"]), wh)
        parse_skin = _to_work(pf.plane(faceparse.SKIN), wh)
    else:
        # Lùi về đa giác của MediaPipe. Kém chính xác ở biên (đó là toàn bộ lý do EasyPortrait tồn
        # tại trong repo này), nhưng ĐÚNG VỊ TRÍ — và vị trí là thứ mặt nạ bảo vệ cần nhất.
        reg = getattr(face, "regions", {}) or {}
        lips = _poly_mask(wh, reg.get("lips"), scale)
        brow = np.clip(_poly_mask(wh, reg.get("brow_l"), scale)
                       + _poly_mask(wh, reg.get("brow_r"), scale), 0, 1)
        eyes = np.clip(_poly_mask(wh, reg.get("eye_l"), scale)
                       + _poly_mask(wh, reg.get("eye_r"), scale), 0, 1)
        teeth = np.zeros(wh, np.float32)    # không nguồn nào cho răng ngoài EasyPortrait
        parse_skin = None
    parts = np.clip(teeth + lips + brow + eyes, 0.0, 1.0)

    # ── HARD: mống mắt ──────────────────────────────────────────────────────────────────────
    iris = np.zeros(wh, np.uint8)
    r = float(face.iris_r_px) * float(getattr(t, "protect_iris", 1.15)) * scale
    sh = 1 << CIRCLE_SHIFT
    for c in (face.eye_l, face.eye_r):
        # Toạ độ CỐ ĐỊNH-ĐIỂM, không làm tròn về ô nguyên: tâm mống mắt hiếm khi rơi đúng tâm ô,
        # và ở ảnh IPD nhỏ thì nửa ô làm tròn là 1.3 px của ảnh gốc — đủ để hở vành.
        cv2.circle(iris, (int(round(float(c[0]) * scale * sh)), int(round(float(c[1]) * scale * sh))),
                   max(1, int(round(r * sh))), 1, -1, shift=CIRCLE_SHIFT)
    d_iris = _dist_outside(iris, ipd_w, HARD_GUARD_CELLS)

    # ── HARD: răng ──────────────────────────────────────────────────────────────────────────
    d_teeth = _dist_outside((teeth > 0.5).astype(np.uint8), ipd_w, HARD_GUARD_CELLS)

    # ── nền theo phân vùng ──────────────────────────────────────────────────────────────────
    seg_bg = np.clip(1.0 - (seg_face + seg_body + hair), 0.0, 1.0)
    # Chỉ tính là NỀN khi đã ra ngoài viền mặt. Bên trong viền mà model nói "không phải người"
    # thì đó là VẬT CHE, và vật che thuộc lớp confidence chứ không thuộc lớp nền — gộp hai thứ
    # làm một sẽ ghim cứng bàn tay đúng như ghim cứng phông, tức tạo nếp gấp ngay mép bàn tay.
    seg_bg = (seg_bg * _smoothstep((d_out - BG_SEG_IN) / 0.10)).astype(np.float32)

    # ── SOFT ────────────────────────────────────────────────────────────────────────────────
    d_hair = _dist_outside((hair > 0.5).astype(np.uint8), ipd_w)

    v_bot = float(np.asarray(face.to_canonical(np.asarray(face.oval, np.float32)))[:, 1].max())
    neck = (((v > v_bot + NECK_BELOW).astype(np.float32))
            * (np.clip(seg_body + seg_face, 0.0, 1.0) > 0.5).astype(np.float32))
    d_neck = _dist_outside((neck > 0.5).astype(np.uint8), ipd_w)

    # Tai = ngoài viền mặt, ở tầm tai, VÀ là da theo bộ phân vùng. Điều kiện cuối là thứ giữ cho
    # dải này không nuốt luôn tóc và phông — xem ghi chú ở `EAR_IN`.
    skin_out = (np.clip(seg_face + seg_body, 0.0, 1.0) > 0.5)
    ear = ((v > EAR_V_TOP) & (v < EAR_V_BOT)
           & (d_out > EAR_IN) & (d_out < EAR_OUT) & skin_out).astype(np.uint8)
    d_ear = _dist_outside(ear, ipd_w)

    d_brow = _dist_outside((brow > 0.5).astype(np.uint8), ipd_w)

    grow = max(1, int(round(LASH_GROW * ipd_w))) | 1
    eyes_bin = (eyes > 0.5).astype(np.uint8)
    lash = cv2.dilate(eyes_bin, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (grow, grow))) - eyes_bin
    d_lash = _dist_outside(lash, ipd_w)

    # Khoang miệng: EasyPortrait không có lớp riêng cho nó, nhưng phần LÕI của lớp môi (co vào)
    # cộng với răng chính là khoang miệng — chỗ mà làm biến dạng sẽ ra hàm răng cong queo.
    er = max(1, int(round(0.05 * ipd_w))) | 1
    lips_bin = (lips > 0.5).astype(np.uint8)
    cavity = cv2.erode(lips_bin, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (er, er)))
    cavity = np.clip(cavity + (teeth > 0.5).astype(np.uint8), 0, 1).astype(np.uint8)
    d_cavity = _dist_outside(cavity, ipd_w)

    # ── VẬT CẦM (HARD, sàn 0.00) — lớp `others` của selfie_multiclass ──────────────────────
    # Đây là phép "mở khoá miền dò vật che" 31/07: KHÔNG nhân `d_in` như lớp conf bên dưới,
    # nên vật nằm NGOÀI viền mặt (chai/son/cọ tì vào cằm — chính là vùng chết 0–0.45 IPD cũ)
    # cũng được bắt. Chỉ dựng nguyên liệu ở đây; bề rộng dải do vòng kín bên `reshape` chọn —
    # xem chú thích `d_occl` ở `ProtectField`.
    #
    # ⚠️ KÍNH MẮT BỊ BẮT LÀ CÓ CHỦ Ý — ĐẠI CA DUYỆT 31/07/2026. ĐỪNG "SỬA".
    # `selfie_multiclass` gán gọng kính vào đúng lớp `others` như nó gán chai/son/cọ, nên trên
    # ảnh đeo kính vùng gọng kính bị ghim cứng 0.00 px y như một vật cầm thật.
    # Lý do Đại ca giữ, nguyên văn: "kính không bị bóp cong". Gọng kính là VẬT CỨNG — mắt người
    # biết trước nó phải thẳng, nên bóp mặt mà kính cong theo là lộ ngay, không hậu kỳ nào cứu.
    # CÁI GIÁ ĐÃ ĐO VÀ ĐÃ CHẤP NHẬN: gọng kính nằm vắt ngang đúng vùng làm việc của thanh Mày và
    # Thái dương ⇒ trên ảnh đeo kính hai thanh đó YẾU hơn, và vì gọng hiếm khi cân đối tuyệt đối
    # trong khung nên mức yếu KHÔNG ĐỀU hai bên: `ffhq_01757` lệch trái/phải 1,1% → 29%.
    # Đổi một lỗi lộ liễu không cứu được (kính cong) lấy một lỗi âm thầm kéo bù được (thanh yếu)
    # là lời — đó là phép tính Đại ca đã chọn.
    # Hành vi này ĐÃ ĐÓNG BĂNG vào mốc đo corpus chốt 31/07 — nhưng tầng 3 của
    # `tests/test_reshape_regression.py` (tầng so mốc ấy) hiện BỎ QUA ra tiếng: mốc đo bằng thước
    # phiên bản 1, mã đã ở phiên bản 2 («THIẾU MỐC SO ĐƯỢC»). Tới khi mốc được đo lại, KHÔNG cổng
    # nào đỏ nếu kính hết bị bắt — giữ hành vi này là việc của người sửa, chưa phải của máy.
    # Đầy đủ: `engine/bench/OCCLUSION-AWARE-RESHAPE.md` §5.6 · tóm tắt: `docs/BAY-RETOUCH.md` §G.
    d_occl = None
    others_p = getattr(src.skin, "others", None) if src.has_hair else None
    if others_p is not None:
        occ_bin = (_to_work(others_p, wh) > OCCL_HARD_T).astype(np.uint8)
        if occ_bin.any():
            # Bỏ mảnh vụn theo TỪNG thành phần liên thông — một cái kẹp tóc 5 px không đáng
            # một hòn đảo keep=0 giữa trán.
            n_lab, lab, stats, _ = cv2.connectedComponentsWithStats(occ_bin, 8)
            amin = OCCL_MIN_AREA_IPD2 * ipd_w * ipd_w
            good = np.zeros(n_lab, bool)
            for li in range(1, n_lab):
                good[li] = stats[li, cv2.CC_STAT_AREA] >= amin
            occ_bin = good[lab].astype(np.uint8)
            if occ_bin.any():
                d_occl = _dist_outside(occ_bin, ipd_w)

    # ── CONFIDENCE ──────────────────────────────────────────────────────────────────────────
    # Bên TRONG viền mặt: tin cậy = "cả hai model đều đồng ý pixel này thuộc về cái đầu này".
    # Phần thiếu là vật che — tay, sản phẩm, gọng kính, micro.
    #
    # BÃO HOÀ RỒI MỚI NHÂN, không phải cộng thô. Đo bằng vật che dựng nhân tạo (mảng phẳng dán
    # lên má) trên cả 4 ảnh, cột TP = mức phạt trung bình trên chính mảng che, FP = mức phạt trên
    # da thật còn lại trong viền mặt:
    #       công thức          TP (xanh)          TP (đen)           FP
    #       cộng thô        0.18–0.88          0.55–0.92        0.065–0.076
    #       max thô         0.67–0.81          0.37–0.87        0.015–0.027
    #       tích bão hoà    0.98–0.995         0.99–0.999       0.031–0.091   ← chọn
    # Cộng thô hỏng vì nó chỉ cần MỘT model nói "là mặt": MediaPipe vẫn cho 0.80 trên mảng màu
    # phẳng dán giữa má (nó nhìn hình dáng đầu chứ không nhìn kết cấu da), nên vật che biến mất
    # khỏi tín hiệu. Bão hoà rồi nhân thì mỗi model có quyền phủ quyết, và vì cả hai đều ≥ 0.9
    # trên da thật nên phép bão hoà đưa chúng về 1.0 — quyền phủ quyết không sinh thêm phạt nhầm.
    def _sat(p):
        return _smoothstep((p - CONF_LO) / (CONF_HI - CONF_LO))

    believable = _sat(np.clip(seg_face + hair, 0.0, 1.0))
    if parse_skin is not None:
        believable = believable * _sat(np.clip(parse_skin + parts, 0.0, 1.0))
    conf = 1.0 - OCCLUDE_STRENGTH * _smoothstep(d_in / 0.10) * (1.0 - believable)

    yaw = float(getattr(face, "yaw", 0.0) or 0.0)
    if abs(yaw) > 1e-3:
        # yaw dương = mặt quay sang TRÁI ẢNH ⇒ nửa u ÂM là nửa ở xa (quy ước bên ở đầu file).
        far = np.clip(-np.sign(yaw) * u, 0.0, None)
        conf = conf * (1.0 - YAW_STRENGTH * abs(np.sin(yaw)) * _smoothstep(far / 1.2))

    out = ProtectField(
        shape=shape, wh=wh, ipd_w=ipd_w, scale=scale, face=face,
        u=u, v=v, d_out=d_out, d_in=d_in,
        d_iris=d_iris, d_teeth=d_teeth, d_hair=d_hair, d_neck=d_neck, d_ear=d_ear,
        d_brow=d_brow, d_lash=d_lash, d_cavity=d_cavity,
        seg_bg=seg_bg, conf=np.clip(conf, 0.0, 1.0).astype(np.float32),
        has_hair=src.has_hair, has_parts=src.has_parts, d_occl=d_occl)

    _FIELD_MEMO.put(key, out)
    return out


# =================================================================================================
# Bề mặt công khai cho người tích hợp
# =================================================================================================


def slider_amplitude(key: str) -> float:
    """
    Biên độ TỐI ĐA (IPD) mà một slider có thể dịch, suy từ bảng `reshape.SLIDERS`.

    Dùng làm mặc định cho `disp_ipd` khi người gọi không đo trường thật. Import muộn để module
    này vẫn nạp được khi `reshape` chưa sẵn sàng (và để không tạo vòng import).
    """
    try:
        from . import reshape
        spec = reshape.SLIDERS.get(key)
        if spec is None:
            return DEFAULT_DISP_IPD
        return float(spec["amp"]) * (2.0 if spec.get("mirror") else 1.0)
    except Exception:
        return DEFAULT_DISP_IPD


def weights(shape: tuple[int, int], face, mc, slider_key: str, t, *,
            revision=None, disp_ipd: float | None = None) -> np.ndarray:
    """
    Trọng số bảo vệ cho MỘT slider: (h, w) float32 trong [0, 1]. 1 = được biến dạng tự do.

    Dùng ở đúng chỗ `reshape.warp()` đang dùng `mc.protect`:

        W  = protect.weights((h, w), face, mc, key, t)
        mx = ident_x + (mx - ident_x) * W
        my = ident_y + (my - ident_y) * W          # hoặc: protect.apply(mx, my, W)

    `disp_ipd` là biên độ dịch chuyển tối đa của trường sắp được nhân, tính bằng IPD. TRUYỀN VÀO
    KHI CÓ: bề rộng chuyển tiếp của mặt nạ phải lớn hơn 1.5 lần biên độ, không thì mặt nạ TỰ nó
    sinh nếp gấp (xem đầu file — engine hiện tại đang mắc đúng lỗi này). Không truyền thì lấy
    biên độ lớn nhất có thể của slider từ bảng `reshape.SLIDERS`, tức nới rộng theo hướng an toàn.
    Đo được biên độ thật: `bench/do_protect.py::disp_amplitude(mx, my, face.ipd)`.

    NHIỀU SLIDER CÙNG LÚC thì KHÔNG được dùng một `W` chung — làm vậy là mất hết ý nghĩa "trường
    riêng cho từng slider". Cách đúng, và vẫn chỉ MỘT lần lấy mẫu ảnh (bất biến số 3 của repo):

        dx = Σ_k dx_k · W_k        dy = Σ_k dy_k · W_k

    tức cộng các trường dịch chuyển ĐÃ nhân trọng số rồi mới `remap` một lần — đường sản xuất làm
    đúng phép ấy theo nhóm ở `reshape._grouped_protected_displacement`.

    Ở KHỔ EXPORT, cân nhắc `ProtectField.work_weights()` thay cho hàm này: nó trả trọng số ở lưới
    512 để nhân vào trường dịch chuyển KHI TRƯỜNG CÒN THÔ, nên chi phí không nhân lên theo số
    slider. Đo được: `weights()` ở 44.8 MP tốn 133 ms MỖI slider (gần như toàn bộ là `cv2.resize`),
    còn đường thô thì một lần phóng cho tất cả. Giá phải trả cũng đã đo: nhân ở lưới MLS 192²
    lệch so với nhân ở khổ đầy đủ tối đa 0.64–0.71 px, tức 0.22%–0.45% IPD. So với biên độ slider
    2–7% IPD thì đó là sai số 3–10% của chính hiệu ứng — chấp nhận được cho preview, cần cân nhắc
    cho export, và sẽ nhỏ đi nếu nhân ở lưới mịn hơn 192².

    `mc` chỉ được ĐỌC: `mc.bgr` lấy ảnh, `mc.parse` lấy lại EasyPortrait đã cache. Module này
    KHÔNG ghi gì vào `MaskCache`.
    """
    bgr = getattr(mc, "bgr", None)
    if bgr is None:
        raise ValueError("weights() cần một MaskCache có thuộc tính .bgr")
    # Đừng kích hoạt `mc.parse` ở khổ tuỳ ý rồi mới bỏ đi trong `sources()`. Chỉ lấy cache đã có
    # khi raster vốn đúng khổ canonical; các khổ khác để `sources()` suy luận một lần ở 1024.
    cached_parse = None
    if max(bgr.shape[:2]) == SOURCE_LONG_EDGE:
        cached_parse = getattr(mc, "_cache", {}).get("parse")
    f = field(bgr, face, t, revision=revision, parse=cached_parse)
    d = slider_amplitude(slider_key) if disp_ipd is None else float(disp_ipd)
    w = f.weights(slider_key, d)
    h, wd = int(shape[0]), int(shape[1])
    if w.shape[:2] != (h, wd):
        # Khổ khác khổ của `mc` là cách dùng hợp lệ (preview dựng trên mảnh cắt, export trên khung
        # đầy đủ) MIỄN LÀ `face` cùng hệ toạ độ. Trường trơn nên resize là đủ.
        w = np.clip(cv2.resize(w, (wd, h), interpolation=cv2.INTER_LINEAR), 0.0, 1.0)
    return w


def occlusion_distance(shape: tuple[int, int], face, mc, t, *,
                       revision=None) -> np.ndarray | None:
    """
    Khoảng cách (IPD) ra NGOÀI vật cầm HARD, ở KHỔ NGƯỜI GỌI. None = không có vật.

    Cùng khuôn với `weights()`: đọc `mc.bgr`, trúng `_FIELD_MEMO` nên gần như 0 ms sau lần đầu.
    Người gọi tự chọn bề rộng dải (vòng kín) rồi `_ramp(d, 0.0, L)` — sàn 0.0 là hợp đồng
    "vật cầm dịch 0.00 px" đã duyệt 31/07.
    """
    bgr = getattr(mc, "bgr", None)
    if bgr is None:
        return None
    cached_parse = None
    if max(bgr.shape[:2]) == SOURCE_LONG_EDGE:
        cached_parse = getattr(mc, "_cache", {}).get("parse")
    f = field(bgr, face, t, revision=revision, parse=cached_parse)
    if f.d_occl is None:
        return None
    h, wd = int(shape[0]), int(shape[1])
    d = f.d_occl
    if d.shape[:2] != (h, wd):
        d = cv2.resize(d, (wd, h), interpolation=cv2.INTER_LINEAR)
    return np.maximum(d, 0.0).astype(np.float32)


def subject_distance(shape: tuple[int, int], face, mc, t, *,
                     revision=None) -> np.ndarray | None:
    """
    Khoảng cách (IPD) ra NGOÀI CHỦ THỂ ở KHỔ NGƯỜI GỌI; None = không có bộ phân vùng.

    Chủ thể = da mặt + da thân + tóc theo phân vùng (cùng tổng với `seg_bg`) ∪ lòng oval, rồi CHỈ
    giữ mảnh liên thông chạm lòng oval HOẶC có tóc chắc (> 0,5) — lọn tóc tách khỏi đầu vẫn đi theo
    như bản 7 (`BCPP_03062026_L3_8__hairside`: lọn ở mép khung). Người đọc duy nhất: hàng rào nền
    của đuôi bản 8 (`reshape._tail_subject_fence`). Áo và vật cầm KHÔNG là chủ thể.

    KHÔNG dùng thẳng `seg_bg < 0.5` — đo 26/09 (Q1/E4), hai chỗ nó sai về silhouette: (1) `seg_bg`
    bị ép 0 tới `BG_SEG_IN` + 0,10 IPD ngoài oval (đúng cho trọng số bảo vệ, sai cho mép chủ thể) —
    `ffhq_24895` gối nền ngay dưới hàm thành «chủ thể» và vẫn trôi 2,0 %IPD; (2) mảng nền màu da rời
    khỏi người — `ffhq_12008` tấm biển nâu góc phải (body 0,23–0,6) vẫn trôi 4,9 %IPD.
    """
    bgr = getattr(mc, "bgr", None)
    if bgr is None:
        return None
    cached_parse = None
    if max(bgr.shape[:2]) == SOURCE_LONG_EDGE:
        cached_parse = getattr(mc, "_cache", {}).get("parse")
    f = field(bgr, face, t, revision=revision, parse=cached_parse)
    src = sources(bgr, revision=revision, parse=cached_parse)      # ô nhớ vừa dựng cho `field`
    if not src.has_hair:
        return None
    wh = f.wh
    oval = f.d_in > 0
    hair = _to_work(src.skin.hair, wh)
    person = (_to_work(src.skin.face, wh) + _to_work(src.skin.body, wh) + hair) > 0.5
    _, lab = cv2.connectedComponents((person | oval).astype(np.uint8), connectivity=8)
    ids = np.unique(lab[oval | (hair > 0.5)])
    subj = np.isin(lab, ids[ids > 0])
    if not subj.any():
        return None
    d = _dist_outside(subj.astype(np.uint8), f.ipd_w)
    h, wd = int(shape[0]), int(shape[1])
    if d.shape[:2] != (h, wd):
        d = cv2.resize(d, (wd, h), interpolation=cv2.INTER_AREA)
    return d.astype(np.float32)


def apply(mx: np.ndarray, my: np.ndarray, w: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Nhân trọng số vào một trường dịch chuyển NGHỊCH cỡ đầy đủ. Không sửa mảng đầu vào."""
    h, wd = mx.shape[:2]
    ix = np.arange(wd, dtype=np.float32)[None, :]
    iy = np.arange(h, dtype=np.float32)[:, None]
    return ((ix + (mx - ix) * w).astype(np.float32),
            (iy + (my - iy) * w).astype(np.float32))


# =================================================================================================
# KIỂM CHỨNG — hàm dùng lại được (test, bàn đo `bench/do_protect.py`)
# =================================================================================================


def jacobian_det(mx: np.ndarray, my: np.ndarray) -> np.ndarray:
    """
    Định thức Jacobian của ánh xạ lấy mẫu, bằng sai phân TRUNG TÂM.

    Ánh xạ ở đây là NGHỊCH (đích → nguồn), nên det > 0 nghĩa là ánh xạ giữ hướng và ảnh không tự
    gấp. det ≤ 0 tại một pixel nghĩa là hai vùng đích khác nhau lấy mẫu cùng một vùng nguồn theo
    hai chiều ngược nhau — đó chính là nếp gấp, và nó nhìn thấy được ngay trên da.

    Sai phân trung tâm chứ không tiến: sai phân tiến lệch nửa pixel nên cho dấu sai ở đúng dải
    một pixel quanh nếp gấp, tức đúng chỗ cần đo.
    """
    dxdx = np.gradient(mx, axis=1)
    dxdy = np.gradient(mx, axis=0)
    dydx = np.gradient(my, axis=1)
    dydy = np.gradient(my, axis=0)
    return (dxdx * dydy - dxdy * dydx).astype(np.float32)


def foldover(mx: np.ndarray, my: np.ndarray) -> dict:
    """Đếm pixel có định thức Jacobian ≤ 0. `count` phải bằng 0."""
    det = jacobian_det(mx, my)
    bad = det <= 0.0
    return {"count": int(bad.sum()), "frac": float(bad.mean()),
            "det_min": float(det.min())}


def _quad_triangle_crosses(mx: np.ndarray, my: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Hai tích có hướng của tam giác A-B-C và A-C-D trong từng ô remap."""
    ax, ay = mx[:-1, :-1], my[:-1, :-1]
    abx = mx[:-1, 1:] - ax
    aby = my[:-1, 1:] - ay
    acx = mx[1:, 1:] - ax
    acy = my[1:, 1:] - ay
    adx = mx[1:, :-1] - ax
    ady = my[1:, :-1] - ay
    abc = (abx * acy - aby * acx).astype(np.float32)
    acd = (acx * ady - acy * adx).astype(np.float32)
    return abc, acd


def _quad_signed_area(mx: np.ndarray, my: np.ndarray) -> np.ndarray:
    """
    Diện tích có dấu của từng ô lưới, tính trong hệ toạ độ CỤC BỘ của chính ô đó.

    Không dùng công thức shoelace trên toạ độ tuyệt đối. Ở ảnh 3200 px, mỗi tích ``x*y`` cỡ
    10^7 nhưng diện tích một ô chỉ cỡ 1; bốn số float32 lớn gần bằng nhau bị trừ để lấy số nhỏ
    nên mất dấu. Đo trên ca bất biến 1600↔3200: công thức cũ báo 23 ô lật tại λ=0.85 trong khi
    cùng công thức chạy float64 và công thức cục bộ đều báo 0. Tệ hơn, số lỗi giả tăng 2→4 khi
    co λ từ 0.75 xuống 0.70, làm hàng rào chặn nhầm bản export.

    Tịnh tiến A về gốc trước khi nhân giữ mọi toán hạng ở cỡ cạnh ô (~1 px), nên float32 còn đủ
    độ chính xác. Hai tam giác A-B-C và A-C-D dùng cùng đường chéo với thứ tự đỉnh của remap.
    """
    abc, acd = _quad_triangle_crosses(mx, my)
    return (0.5 * (abc + acd)).astype(np.float32)


def quad_flips(mx: np.ndarray, my: np.ndarray) -> dict:
    """
    Tự cắt của LƯỚI WARP, đo bằng diện tích CÓ DẤU của từng ô lưới.

    Khác `foldover` ở chỗ đây là phép kiểm RỜI RẠC trên chính tứ giác mà `remap` nội suy, không
    phải trên đạo hàm xấp xỉ. Ô có diện tích ≤ 0 nghĩa là bốn đỉnh đã đảo thứ tự vòng — lưới đâm
    xuyên chính nó. Hai phép kiểm phải cùng kết luận; nếu không thì một trong hai sai, và đó là
    lý do giữ cả hai thay vì chọn một.
    """
    abc, acd = _quad_triangle_crosses(mx, my)
    area = (0.5 * (abc + acd)).astype(np.float32)
    # Tổng diện tích dương CHƯA đủ: một tam giác âm có thể bị tam giác kia dương lớn hơn che
    # mất. `cv2.remap` nội suy trên cả ô, nên chỉ giao ô khi CẢ HAI nửa cùng giữ chiều.
    bad = (abc <= 0.0) | (acd <= 0.0)
    return {"count": int(bad.sum()), "frac": float(bad.mean()), "area_min": float(area.min())}


def dem_topo(mx: np.ndarray, my: np.ndarray, *, det_margin: float = 0.0,
             dai: int = 256) -> tuple[int, int]:
    """
    Đếm MỘT LƯỢT hai chỉ số tô-pô của cùng một ánh xạ: (số pixel có định thức Jacobian
    ≤ ``det_margin``, số ô lưới tự cắt). TRÙNG BIT với cặp gọi rời
    ``(jacobian_det(mx, my) <= det_margin).sum()`` + ``quad_flips(mx, my)["count"]``.

    VÌ SAO CÓ HÀM NÀY (PERF 27/08): `reshape.topology_guard` kiểm khổ thật bằng HAI phép rời
    trên CÙNG (mx, my) — mỗi phép tự quét mảng 60 MP một lượt và cấp ~15 mảng tạm cả khung
    (240 MB/mảng), tổng ~0,77 s/warp chỉ cho hai lượt kiểm. Quét theo DẢI ngang thì mỗi dải
    còn nóng trong cache được đo cả hai chỉ số luôn, và mảng tạm co từ cỡ-khung về cỡ-dải.

    VÌ SAO TRÙNG BIT — từng phép con y nguyên, chỉ đổi cách CHIA MẢNG:
      · `np.gradient(axis=1)` độc lập theo hàng ⇒ tính trên dải nào cũng ra đúng hàng đó.
      · `np.gradient(axis=0)` sai phân trung tâm chỉ nhìn ±1 hàng ⇒ dải chờm 1 hàng mỗi phía
        cho lại đúng giá trị cả khung; hàng biên ảnh thật (không có hàng chờm) rơi đúng vào
        công thức một phía của chính `np.gradient` — y hệt bản cả khung.
      · các hiệu/tích của `_quad_triangle_crosses` thuần elementwise; ô hàng i chỉ đọc hàng
        ảnh i và i+1 ⇒ dải [y0, y1) tính ô [y0, min(y1, h−1)) là đủ và không đếm trùng.
      · hai count là TỔNG SỐ NGUYÊN của mặt nạ từng phần tử ⇒ không phụ thuộc thứ tự cộng.
    `.astype(np.float32, copy=False)` giữ đúng ngữ nghĩa bản cũ (ép float64 → float32 trước
    khi so ngưỡng) mà không trả giá bản sao khi đầu vào đã là float32 — đường nóng luôn là
    float32 nên đây là no-op.

    KHÔNG thay `jacobian_det`/`quad_flips`: hai hàm đó vẫn là thước công khai (unfold, bench,
    test, `_occlusion_keep` chỉ cần det) — hàm này chỉ là đường gộp cho chỗ cần CẢ HAI số.
    """
    folds, quads = dem_topo_nguong(mx, my, (det_margin,), dai=dai)
    return folds[0], quads


def dem_topo_nguong(mx: np.ndarray, my: np.ndarray, margins: tuple[float, ...], *,
                    dai: int = 256) -> tuple[tuple[int, ...], int]:
    """Count several Jacobian thresholds in the same striped scan. Topology needs both actual
    folds (0) and the safety margin (.20); repeating derivatives/quad geometry buys no information.
    Counts are integer sums of the same float32 comparisons as `dem_topo`. No threshold changes."""
    h, w = mx.shape[:2]
    n_fold = [0] * len(margins)
    n_quad = 0
    for y0 in range(0, h, dai):
        y1 = min(y0 + dai, h)
        # ── Jacobian trên dải chờm ±1 hàng ─────────────────────────────────────────────
        t0 = max(y0 - 1, 0)
        t1 = min(y1 + 1, h)
        gx = mx[t0:t1]
        gy = my[t0:t1]
        dxdx = np.gradient(gx, axis=1)
        dxdy = np.gradient(gx, axis=0)
        dydx = np.gradient(gy, axis=1)
        dydy = np.gradient(gy, axis=0)
        v0 = y0 - t0
        v1 = v0 + (y1 - y0)
        det = (dxdx[v0:v1] * dydy[v0:v1]
               - dxdy[v0:v1] * dydx[v0:v1]).astype(np.float32, copy=False)
        for i, margin in enumerate(margins):
            n_fold[i] += int((det <= margin).sum())
        # ── Ô lưới: hàng ô [y0, q1−1) cần hàng ảnh [y0, q1) ───────────────────────────
        q1 = min(y1 + 1, h)
        if q1 - y0 >= 2:
            abc, acd = _quad_triangle_crosses(mx[y0:q1], my[y0:q1])
            n_quad += int(((abc <= 0.0) | (acd <= 0.0)).sum())
    return tuple(n_fold), n_quad


def unfold(mx: np.ndarray, my: np.ndarray, ipd: float, *, max_iter: int = 14,
           radius_ipd: float = 0.015,
           pin: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray, dict]:
    """
    Gỡ nếp gấp: làm mượt CỤC BỘ trường dịch chuyển ở đúng chỗ định thức ≤ 0, cho tới khi hết.

    VÌ SAO CẦN, dù mặt nạ đã được nới đủ rộng: một phần nếp gấp KHÔNG do mặt nạ sinh ra mà có sẵn
    trong trường MLS thô. Đo trên 4 ảnh, kéo hết cỡ: `jaw_l` 197 px, `cheekbone_l` 139 px,
    `jaw_r` 61 px, `v_shape_l` 61 px — tất cả nằm NGAY TRÊN đường viền hàm (d_out ≈ 0.002 IPD),
    tức do chính phép MLS chứ không do bảo vệ. Module này không sở hữu `reshape.py`, nên nó đưa
    ra phép sửa hậu kỳ thay vì im lặng báo "không đạt".

    BÁN KÍNH TĂNG DẦN THEO VÒNG LẶP. Một nếp gấp có det = −0.46 thì một lần blur bán kính nhỏ
    không đủ; bản trước dùng bán kính cố định và đo được kẹt ở 68 → 60 → 61 (dao động, không hội
    tụ). Nhân đôi bán kính sau mỗi hai vòng thì mọi ca trong bộ mẫu về 0.

    Chỉ đụng vào HỘP BAO của các nếp gấp, không blur cả khung: nếp gấp chiếm dưới 0.01% diện tích,
    và làm mượt cả trường sẽ hạ biên độ hợp lệ ở nơi không có vấn đề gì.

    `pin` là mặt nạ HARD (0 ở nơi cấm tuyệt đối). Sau mỗi vòng, trường được ghim lại theo nó —
    không có bước này thì chính phép gỡ nếp gấp sẽ làm mống mắt dịch, và đo được là 0.38 px.

    Trả (mx, my, thống_kê); `thống_kê["moved_px"]` là mức thay đổi lớn nhất của trường tính bằng
    pixel — người tích hợp cần con số đó để biết phép sửa có làm hỏng hình dạng không.
    """
    mx = np.array(mx, np.float32, copy=True)
    my = np.array(my, np.float32, copy=True)
    h, w = mx.shape[:2]
    ix = np.arange(w, dtype=np.float32)[None, :]
    iy = np.arange(h, dtype=np.float32)[:, None]
    r0 = max(1, int(round(radius_ipd * float(ipd))))
    before = foldover(mx, my)["count"]
    moved = 0.0
    it = 0
    for it in range(1, max_iter + 1):
        # HAI phép kiểm cùng lúc: sai phân trung tâm bắt được nếp gấp trơn, còn diện tích có dấu
        # của ô lưới bắt được ca lưới đâm xuyên mà đạo hàm xấp xỉ làm nhẵn mất. Dùng một cái thì
        # bản trước để lọt 5 ô — ít, nhưng "ít nếp gấp" không phải một hạng mục.
        bad = (jacobian_det(mx, my) <= 1e-6).astype(np.uint8)
        qa, qb = _quad_triangle_crosses(mx, my)
        bad[:-1, :-1] |= ((qa <= 0.0) | (qb <= 0.0)).astype(np.uint8)
        if not bad.any():
            break
        r = (r0 * (1 << (it - 1) // 2)) | 1
        pad = 3 * r
        ys, xs = np.nonzero(bad)
        y0, y1 = max(0, ys.min() - pad), min(h, ys.max() + pad + 1)
        x0, x1 = max(0, xs.min() - pad), min(w, xs.max() + pad + 1)
        sl = (slice(y0, y1), slice(x0, x1))

        # Nở vùng "xấu" ra rồi làm mềm: blur phải phủ cả HAI BÊN nếp gấp, không thì phép trộn tự
        # nó tạo một bậc mới ngay cạnh chỗ vừa sửa.
        soft = cv2.GaussianBlur(bad[sl].astype(np.float32), (r, r), 0,
                                borderType=cv2.BORDER_REPLICATE)
        soft = np.clip(soft * (4.0 * r), 0.0, 1.0)
        soft = cv2.GaussianBlur(soft, (r, r), 0, borderType=cv2.BORDER_REPLICATE)
        for m in (mx, my):
            sm = cv2.GaussianBlur(m[sl], (r, r), 0, borderType=cv2.BORDER_REPLICATE)
            new = m[sl] * (1.0 - soft) + sm * soft
            moved = max(moved, float(np.abs(new - m[sl]).max()))
            m[sl] = new
        if pin is not None:
            mx[sl] = ix[:, x0:x1] + (mx[sl] - ix[:, x0:x1]) * pin[sl]
            my[sl] = iy[y0:y1] + (my[sl] - iy[y0:y1]) * pin[sl]
    after = foldover(mx, my)["count"]
    return mx, my, {"before": before, "after": after, "iters": it, "moved_px": moved}
