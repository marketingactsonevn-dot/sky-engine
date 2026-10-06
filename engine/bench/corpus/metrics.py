"""
Bộ ĐO hồi quy cho `reshape` — chạy trên mọi ảnh của corpus, mọi slider.

=================================================================================================
FILE NÀY KHÔNG SỬA GÌ. NÓ CHỈ ĐO.
=================================================================================================
Mọi số ở đây đo trên TRƯỜNG DỊCH CHUYỂN THẬT mà `reshape.warp()` sẽ dùng — cùng `displacement()`,
cùng `mc.protect`, cùng thứ tự phép toán. Không tái dựng lại phép biến dạng bằng công thức riêng:
một bộ đo tự tính lại thuật toán sẽ xanh khi thuật toán hỏng và đỏ khi thuật toán đúng, và đó là
thứ tệ hơn không đo gì.

=================================================================================================
BẢY PHÉP ĐO, VÀ MỖI PHÉP TRẢ LỜI CÂU HỎI GÌ
=================================================================================================
1. RÒ VÀO TÓC / NỀN        "kéo slider hàm thì bao nhiêu phần dịch chuyển rơi lên tóc?"
   Chia mặt phẳng ảnh thành bốn vùng LOẠI TRỪ NHAU theo thứ tự ưu tiên tóc → mặt → thân → nền,
   rồi tính tỉ trọng của Σ|d| trong từng vùng. Bốn số cộng lại đúng 100%.
   Ưu tiên TÓC TRƯỚC là có chủ ý: ở thái dương, viền mặt của MediaPipe chạy dưới chân tóc, nên
   một pixel vừa "trong viền mặt" vừa "là tóc". Pixel đó là TÓC — kéo nó ra thì người xem thấy
   tóc biến dạng, không thấy da biến dạng.

2. SAI SỐ BIÊN DA NHÌN THẤY  "điểm điều khiển của slider gọt viền có nằm trên đường da không?"
   Đây là phép đo gần gốc rễ nhất. Bản `control_points()` đầu tiên lấy điểm bằng bước nhảy chỉ số
   (`face.oval[::3]`, nay là `anatomy.build`), nên điểm nào sống sót là ngẫu nhiên. Nếu điểm điều khiển nằm cách đường
   da nhìn thấy được 6% bề rộng mặt thì slider đang gọt vào chỗ không phải viền mặt — và không
   một hằng số biên độ nào cứu được điều đó.
   Đơn vị: % BỀ RỘNG MẶT (không phải % IPD) — vì đây là sai số VỊ TRÍ trên đường viền.

3. ĐỐI XỨNG                 "cùng một giá trị cho _l và _r có cho cùng biên độ không?"
   CHỈ chạy trên ảnh CHÍNH DIỆN (|yaw| < 8°, |roll| < 8°). Mặt quay ngang thì hai nửa khác nhau
   THẬT, và đòi chúng bằng nhau là đòi sai. TỪ 02/08 (đợt 4) cổng chấm trên DƯ LƯỢNG SOLVER
   (khoá `.resid`): đỉnh trường THÔ — lưới MLS × fade, TRƯỚC keep/occ — chia hệ số bù tư thế
   `anatomy.pose_gain` của từng bên. Vì trường SAU bảo vệ đo hình học vật che của tấm ảnh chứ
   không đo solver: mask cắt đúng bên có tóc/đạo cụ đẩy 12.6% thành 38% trên studio trong khi
   dư lượng solver thật chỉ 0.65% (DIEU-TRA-JAW-VSHAPE.md §4). `.max_px` sau bảo vệ vẫn ĐO và
   LƯU làm chẩn đoán per-image, kèm `att` = đỉnh-sau-mask ÷ đỉnh-thô từng bên để đọc được mask
   cắt bên nào bao nhiêu.
   TỪ 02/08 (đợt 6) chia THÊM `anatomy.lever_arm`: bốn slider `mode="rotate"` khai biên độ bằng
   ĐỘ, nên so chúng bằng PIXEL là bắt nửa mặt có cánh tay đòn ngắn hơn phải đi xa bằng nửa kia —
   một đòi hỏi SAI về hình học, và nó là toàn bộ 4/7 mục đỏ họ `tilt` của bảng 02/08 (hồi quy
   dư lượng theo chênh cánh tay đòn: hệ số 1.084, R² 0.902). `lever_arm` trả 1.0 cho 44/48
   slider nên 11 cặp còn lại đọc y hệt trước. Và cổng CHỈ chấm dòng có n ≥ `SYM_MIN_N`.

4. MỐNG MẮT / RĂNG SAU BẢO VỆ  "mask bảo vệ có thật sự chặn không?"
   Kỳ vọng 0.00 px. Đã đo được 0.00 px trước đây; phép đo này tồn tại để nếu ai đó sửa
   `mc.protect` thì nó đỏ NGAY, chứ không phải sáu tuần sau khi có người nhìn thấy mắt búp bê.

5. FOLD-OVER (Jacobian đổi dấu)  "ảnh có bị gấp lên chính nó không?"
   det J ≤ 0 nghĩa là vùng đó bị lộn mặt trong ra ngoài — ảnh ra sẽ có một vệt gương lặp lại.
   Chỉ đếm ở nơi trường dịch chuyển thật sự hoạt động (|d| > 0.05 px), không đếm nhiễu ở xa.

6. PREVIEW ≠ EXPORT         "khung xem trước có khớp ảnh xuất không?" (luật 3 của repo)
   Chạy `displacement()` ở HAI độ phân giải rồi so tại 478 landmark, quy về pixel của ảnh lớn.
   Đây là bất biến kiến trúc: trường dịch chuyển được định nghĩa theo IPD nên PHẢI co giãn
   tuyến tính. Lệch ở đây là lỗi hình học thuần, không cần khuôn mặt nào để tái hiện.

7. BIÊN ĐỘ                  "kéo hết cỡ thì dịch được bao nhiêu?"
   %IPD của |d| lớn nhất. Slider chết (0.0 px) hiện ra ở đây. Chuyên nghiệp 8–15%; bản hiện
   tại đo được 1.8–5.6%.

=================================================================================================
KHỔ LÀM VIỆC
=================================================================================================
Mọi thứ đo ở CẠNH DÀI 1024 px. Chọn 1024 vì đó đúng bằng khổ gốc của ảnh FFHQ (không resize,
không thêm nhiễu nội suy vào mask), và ảnh studio 45 MP thì thu về cùng khổ để hai loại so được
với nhau. Tỉ lệ phần trăm gần như bất biến theo khổ; các số PIXEL thì không, nên chúng luôn đi
kèm bản quy đổi %IPD.
"""
from __future__ import annotations

import dataclasses
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from retouch import anatomy, core, faceparse, landmarks, masks, protect, reshape, segment, tuning  # noqa: E402
from retouch.landmarks import Face                                       # noqa: E402
from retouch.params import (  # noqa: E402
    ReshapeParams, PIPELINE_VERSION_CURRENT, PIPELINE_VERSION_BAN_8,
    PIPELINE_VERSION_FACE_SIZE_LOCAL, PIPELINE_VERSION_HEADPOSE_CANONICAL, PIPELINE_VERSIONS,
)

sys.path.insert(0, str(Path(__file__).resolve().parent))
import manifest as M                                                     # noqa: E402
import tags as T                                                         # noqa: E402

WORK_LONG = 1024
PREVIEW_LONG = 1600         # đúng `maxSize` mà app gửi cho endpoint preview
SLIDER_MAX = 100.0          # đo ở HẾT CỠ: biên độ nhỏ thì mọi số chìm dưới nhiễu nội suy

#: PHIÊN BẢN CỦA CÁI THƯỚC — tăng MỖI LẦN định nghĩa của một chỉ số đổi, kể cả khi engine không
#: đổi một dòng. `run()` đóng dấu nó vào mọi file kết quả, `baseline.accept` chép nó vào mốc, và
#: `baseline.compare` TỪ CHỐI so hai bảng khác phiên bản (trả `metric_version_mismatch`, 0 dòng
#: «hồi quy»): đem thước mới đo lại mốc cũ rồi gọi chỗ chênh là ảnh hỏng đi là bịa ra hồi quy.
#:
#: VÌ SAO CÓ (QA-01, 18/09/2026): mọi mốc tới nay KHÔNG mang dấu nào, nên lần đổi thước 02/08
#: (đối xứng chia thêm `lever_arm`) chỉ còn sống trong chú thích — file JSON không tự nói được nó
#: đo bằng thước nào. Mốc không có dấu được đọc là phiên bản 1.
#:
#:   1  mọi file tới 18/09/2026 (không đóng dấu).
#:   2  18/09/2026 — `iris_px`/`teeth_px` của BA TRƯỜNG TƯ THẾ ĐẦU và `iris_px` của `face_size`
#:      đổi nghĩa (xem `HEADPOSE`, `IRIS_SCALED` và mục 4 của `measure_slider`); thêm
#:      `iris_follow_px`/`teeth_follow_px`. Mọi chỉ số của mọi slider KHÁC giữ nguyên từng bit.
#:   3  26/09/2026 (Q1/E4) — `bg_peak_ipd`/`bg_near_peak_ipd`: dải nền «sát silhouette» (được phép
#:      dịch để lấp chỗ mặt thu) đo từ MÉP CHỦ THỂ của `ctx.zone` (mọi pixel không-nền: tóc ∪ mặt ∪
#:      da thân) thay vì từ vòng oval mesh. Lý do và số đo ở `ImageCtx.bg_dist`. Thêm
#:      `bg_peak_oval_ipd` = đúng định nghĩa bản 2 (chẩn đoán, không cổng) để so được qua mốc cũ.
#:      Và `iris_px` của `protect.IRIS_SCALES` (Eyeball Size): khớp đồng dạng trên phần mống mắt
#:      NHÌN THẤY (đĩa ∩ vòng mi) thay vì cả đĩa — phần khuất dưới mi là DA MI, hợp đồng của thanh
#:      buộc nó đứng yên; lý do và số đo ở `ImageCtx.iris_vis_parts`. Thêm `iris_lid_px` (chẩn đoán,
#:      không cổng). Mọi chỉ số khác giữ nguyên từng bit.
METRIC_VERSION = 3

#: Cặp (slider, chỉ số) ĐỔI NGHĨA ở từng phiên bản — để `baseline.compare` nói được chính xác
#: CÁI GÌ không còn so được chứ không chỉ nói «khác phiên bản».
METRIC_CHANGES: dict[int, str] = {
    2: "iris_px + teeth_px của head_pitch/head_yaw/head_roll (đứng yên → giữ HÌNH + đi theo); "
       "iris_px của face_size (rigid → đồng dạng); thêm iris_follow_px/teeth_follow_px",
    3: "bg_peak_ipd + bg_near_peak_ipd của MỌI slider: dải nền sát silhouette đo từ mép chủ thể "
       "(ctx.zone ≠ nền) thay vì vòng oval mesh; thêm bg_peak_oval_ipd (định nghĩa bản 2, chẩn đoán); "
       "iris_px của eyeball_size_l/r: đồng dạng trên đĩa ∩ vòng mi (phần nhìn thấy); thêm iris_lid_px",
}

#: NGƯỠNG "SLIDER CHẾT", px. MỘT hằng số cho cả file — hai ngưỡng khác nhau là một cái bẫy đã
#: sập một lần rồi, ghi lại ở đây để không sập lần nữa.
#:
#: `displacement()` KHÔNG thoát sớm khi mọi slider bằng 0: nó vẫn giải MLS với cặp điểm trùng
#: nhau rồi nội suy lưới 192² lên cỡ ảnh. Dư lượng float32 đo được 4.6e-05 … 1.5e-04 px.
#: Bản trước dùng 1e-4 để quyết định "có tính tỉ lệ rò không" nhưng 1e-6 để quyết định
#: "slider có chết không". Hậu quả đo được trên 396 ảnh: sáu slider chết hẳn vẫn được báo là
#: SỐNG, và tệ hơn — chúng được gán "rò vào tóc 33.9%", một con số sinh ra từ việc chia nhiễu
#: float cho chính nó. Một chỉ số bịa ra trông y hệt một phát hiện.
#:
#: 1e-3 px = một phần nghìn pixel: cao hơn dư lượng đo được gần một bậc, và thấp hơn ngưỡng
#: nhìn thấy được nhiều bậc.
DEAD_PX = 1e-3

ALL_SLIDERS: list[str] = [f.name for f in dataclasses.fields(ReshapeParams)]

#: Slider CÓ CẶP trái/phải. Chỉ nhóm này cần đo thêm trường THÔ (cho dư lượng solver của phép
#: đo 3) — slider không cặp thì không ai so L/R, đo thô cho nó là trả tiền hai `cv2.resize`
#: cho một con số không ai đọc.
PAIRED_SLIDERS: frozenset = frozenset(s for ab in M.pairs().values() for s in ab)

#: BA TRƯỜNG TƯ THẾ ĐẦU — rọ RIÊNG của phép đo 4, cùng nguồn và cùng lý do với rọ `HEADPOSE` của
#: `tests/test_reshape_regression.py` §1.5 (đọc khối chú thích ở đó trước).
#:
#: CÁI HỎNG ĐÃ ĐO (QA-01, 18/09/2026). Phép đo 4 chia slider theo hai tập của `protect`; khoá vắng
#: cả hai rơi vào hợp đồng «mống mắt/răng ĐỨNG YÊN, tối đa 0,5 px». Head Pose vắng cả hai — đúng,
#: vì nó không bao giờ đi qua `protect.keep_for` (`keep = 1.0` ở `_grouped_protected_displacement`)
#: — nhưng nó XOAY CẢ KHỐI ĐẦU nên mống mắt và răng BẮT BUỘC đi theo. Bộ kiểm đã sửa rọ này từ
#: 08/09; thước corpus thì chưa, nên lượt đo 446 ảnh ngày 25/08 (`baseline/latest.json`) ghi
#:      head_pitch  iris_px med 9,303 · teeth_px med  9,391
#:      head_yaw    iris_px med 9,627 · teeth_px med 10,097
#:      head_roll   iris_px med 9,106 · teeth_px med  7,834
#: và `verdict()` chấm cả SÁU là vi phạm cổng 0,5 — sáu dòng đỏ ĐÚNG HÀNH VI THIẾT KẾ.
#: KHÔNG chữa bằng cách khai ba khoá vào `protect.IRIS_MOVES`/`TEETH_FOLLOWS`: hai tập ấy là đầu
#: vào thật của mặt nạ bảo vệ, đổi chúng là đổi ảnh để lấy về một con số (xem §1.5 của bộ kiểm).
#:
#: HỢP ĐỒNG ĐÚNG, và nó KHÔNG lỏng hơn: `iris_px` của ba trường này = RMS méo còn lại sau phép
#: rigid tốt nhất (mống mắt đi theo đầu nhưng phải GIỮ HÌNH — cùng thước với nhóm Eyes, cùng cổng
#: 0,5 px); `teeth_px` = None (răng đi theo là đúng, không có gì để chấm «đứng yên»); thêm hai số
#: chẩn đoán `iris_follow_px`/`teeth_follow_px` và `verdict()` ĐỎ nếu chúng KHÔNG dịch — tức cái
#: kiểu hỏng ngược lại (ai đó ghim mống mắt trong khi mi dịch ⇒ xé nhãn cầu) vẫn bị bắt.
#: Đọc từ `reshape.HEADPOSE_KEYS`, không chép tay: thêm trục thứ tư thì rọ tự theo.
HEADPOSE: frozenset = frozenset(reshape.HEADPOSE_KEYS)

#: Slider PHÓNG/THU cả mống mắt một cách hợp lệ ⇒ thước giữ-hình của chúng là ĐỒNG DẠNG (quay +
#: tịnh tiến + MỘT hệ số phóng đều), không phải rigid.
#:
#: `face_size`: phép đồng dạng thuần của cả khuôn mặt — `reshape` cố ý KHÔNG cho nó qua chốt
#: rigid mống mắt («hình TRÒN thành hình TRÒN theo định nghĩa», xem `_grouped_protected_
#: displacement`). Thước rigid đọc chính phần PHÓNG ấy thành «méo» — cỡ (s−1)·r/√2 — nên lượt
#: 446 ảnh 25/08 ghi med 1,151 px / p95 1,779 px và `verdict()` chấm đỏ (cổng 0,5) một thanh đang
#: làm đúng việc của nó. Đo lại 18/09 ở khổ 1024, cùng MỘT trường, hai thước:
#:      BCPP_03062026_L3_8   (mống mắt r 21,4 px)   rigid 1,095 px → đồng dạng 0,016 px
#:      demo_train_27        (r 15,9 px)            rigid 0,835 px → đồng dạng 0,016 px
#:      BCPP_09072026_L1_12  (r 12,9 px)            rigid 0,681 px → đồng dạng 0,017 px
#: Thước đồng dạng vẫn bắt thứ PHẢI bắt (ellipse, gợn): co dãn KHÔNG đều vẫn để lại dư lượng —
#: `tests/test_corpus_metrics_headpose.py` ghim điều đó bằng một trường tổng hợp.
#: `protect.IRIS_SCALES` (RS-01 «Eyeball Size» đợt 2 khai các thanh phóng riêng con ngươi ở đó)
#: vào cùng rọ, để ngày thanh ấy sống dậy thước này không kết tội nó vì đã phóng.
IRIS_SCALED: frozenset = frozenset({"face_size"}) | frozenset(protect.IRIS_SCALES)

#: Sàn «ĐÃ đi theo», px — đúng con số 1e-4 mà bộ kiểm §1.5 dùng cho hai gate «kéo … đi cùng».
FOLLOW_MIN_PX = 1e-4


def _frontal(face: Face) -> bool:
    """Chính diện theo đúng lưới lọc của phép đo 3 — MỘT định nghĩa cho cả hai chỗ dùng
    (`measure_slider` quyết định có đo trường thô không, `measure_image` quyết định có so L/R
    không); hai bản chép tay của cùng một điều kiện là hai chỗ để chúng trôi khỏi nhau."""
    return abs(float(face.yaw) * T.DEG) < 8.0 and abs(float(face.roll) * T.DEG) < 8.0

# =================================================================================================
# HAI TẦNG NGHIỆM THU — và đừng lẫn chúng
# =================================================================================================
# TẦNG 1 · GATES dưới đây là MỤC TIÊU THIẾT KẾ: "engine đạt chuẩn chuyên nghiệp nghĩa là gì".
#   Chúng KHÔNG được đặt bằng cách nhìn số hiện tại rồi cộng thêm chút đệm — làm thế thì cổng
#   chỉ chứng nhận lại hiện trạng. Bản engine hôm nay TRƯỢT vài cổng trong đây, và đó là kết
#   quả đúng: cổng đang mô tả đích, không mô tả điểm xuất phát.
#
# TẦNG 2 · `baseline.py` so lần chạy này với lần đã DUYỆT gần nhất. Đây mới là cổng dùng hằng
#   ngày: nó bắt HỒI QUY, và nó có nghĩa ngay cả khi tầng 1 còn đỏ.
#
# Chỉ có tầng 1 thì mọi patch đều đỏ và không ai đọc nữa. Chỉ có tầng 2 thì engine có thể đứng
# yên ở mức tồi mãi mãi mà vẫn xanh.
GATES = {
    # ── NỚI 15.0 → 30.0 NGÀY 04/08/2026, THEO LỆNH TRỰC TIẾP CỦA ĐẠI CA ────────────────────
    #
    # Đây là loại thay đổi mà sổ bất biến CẤM làm âm thầm ("cấm nới gate cho xanh"), nên nó
    # được ghi ở đây cùng lý do và cùng số đo, không phải sửa một con số rồi đi tiếp.
    #
    # VÌ SAO PHẢI NỚI: ngày 03/08 lớp bảo vệ theo mặt nạ TÓC bị gỡ hẳn khỏi `protect.keep_for`.
    # Đó không phải hồi quy — đó là QUYẾT ĐỊNH SẢN PHẨM, lấy từ quan sát trực tiếp trên Evoto:
    # Evoto kéo LUÔN cả tóc khi bóp mặt, và cái làm nó nhìn đúng là trường biến dạng mượt chứ
    # không phải một mặt nạ ghim tóc lại. Chính lớp ghim đó tạo vết lõm ở thái dương (đo được
    # trọng số dọc viền của `temple_l` chỉ 0.131 trong khi đoạn viền giáp nền ngay cạnh chạy
    # ~1.0). Ngưỡng 15.0 sinh ra để canh một cơ chế NAY KHÔNG CÒN TỒN TẠI.
    #
    # SỐ ĐO ĐẶT RA NGƯỠNG MỚI — 3 ảnh demo × 8 slider giáp tóc, sau khi đã gỡ mặt nạ:
    #       temple_r          21.1 / 28.0 / 12.0   → trung vị 21.1
    #       forehead_height   20.3 / 23.3 / 17.5   → trung vị 20.3
    #       brow_height_l     11.2 / 11.9 / 19.8   → trung vị 11.9
    #       temple_l           8.4 /  9.5 / 15.7   → trung vị  9.5
    #       face_width_l       3.3 /  4.8 /  6.7   · cheekbone_l 1.0 / 1.0 / 6.3
    #       face_l             0.5 /  0.6 /  5.1   · jaw_l       0.7 / 0.1 / 5.0
    #   toàn mẫu: trung vị 7.6 · p90 20.9 · max 28.0
    #
    # 30.0 = đỉnh đo được (28.0) cộng biên mỏng. KHÔNG chọn rộng hơn: một hồi quy kéo-lây-cả-
    # mảng-tóc thật đo được 56–87% ở bản trước khi có `owned_hair` (DIEU-TRA-HAIR-LEAK.md), nên
    # 30.0 vẫn bắt được đúng loại hỏng mà cổng này sinh ra để bắt.
    #
    # KHÔNG MẤT THÔNG TIN: phần tóc NẰM TRONG vùng ảnh hưởng của slider vẫn được đo riêng ra
    # `owned_hair_motion_pct` và KHÔNG bị chấm — muốn biết một slider kéo tóc bao nhiêu thì đọc
    # số đó, đừng đọc cổng này.
    #
    # CỠ MẪU: 3 ảnh, không phải 44. Chạy lại corpus đầy đủ rồi soát lại con số này là việc còn
    # nợ; ghi ra đây để người sau biết nó dựa trên bao nhiêu bằng chứng.
    "hair_leak_pct":      30.0,   # [LỊCH SỬ: 15.0 — "trên 15% là người xem thấy tóc nhũn trước
                                  #  khi thấy mặt gọn", đúng khi tóc còn bị ghim; xem khối trên]
    "bg_peak_ipd":         2.0,   # %IPD — pixel NỀN dịch xa nhất. Đây mới là số nhìn thấy được:
                                  # khung cửa hay chân phông cong lên là do PEAK, không do tỉ trọng
    "bg_leak_pct":        55.0,   # tỉ trọng Σ|d| trên nền. Lỏng CÓ CHỦ Ý: nền rộng gấp nhiều lần
                                  # mặt nên tỉ trọng lớn là hệ quả của DIỆN TÍCH, không phải của
                                  # sai sót. Giữ lại chỉ để bắt hồi quy thô bạo.
    "skin_edge_err_p95":   4.0,   # % bề rộng mặt; 4% ≈ 6 px trên mặt rộng 150 px
    "symmetry_resid_pct":  5.0,   # DƯ LƯỢNG SOLVER: lệch L/R của đỉnh trường THÔ (lưới MLS ×
                                  # fade, TRƯỚC keep/occ) sau khi chia `pose_gain` từng bên.
                                  # CĂN CỨ (DIEU-TRA-JAW-VSHAPE.md §4, đo 02/08): trung vị jaw
                                  # 0.65 / v_shape 2.39 trên n=11 studio chính diện; 0.47 / 1.93
                                  # trên n=6 FFHQ đối chứng — hai quần thể TRÙNG NHAU trên thước
                                  # này, nên MỘT ngưỡng chung, không cần phủ theo nguồn. 5.0 ≈ 2×
                                  # trung vị xấu nhất đã đo: một hồi quy MLS 5% nổi ngay trên nền
                                  # 0.65, còn bất đối xứng riêng + nhiễu bộ dò thì không chạm tới.
                                  # [LỊCH SỬ: "symmetry_diff_pct" 10.0 (đề bài) chấm trên trường
                                  # SAU bảo vệ — gỡ 02/08 đợt 4 vì nó gộp bù tư thế chủ ý + mask
                                  # cắt lệch bên do vật che vào "tội" solver; `.max_px` vẫn được
                                  # đo và lưu làm chẩn đoán per-image, chỉ không còn làm cổng.]
                                  #
                                  # CẢNH BÁO CHO NGƯỜI ĐỊNH NỚI CON SỐ NÀY (đo 02/08 đợt 6):
                                  # với THƯỚC CŨ (chia pixel), ở |yaw| < 2° trên CẢ quần thể,
                                  # `brow_tilt` thô có trung vị 4.03% / p95 5.38% — tức sàn tự
                                  # nhiên đã gần chạm 5.0, và `ffhq_00586` giữ nguyên
                                  # −4.8…−5.6% qua 5 điều kiện ảnh khác nhau (soft, kính, tối,
                                  # roll 18°). Một con số bám dai như thế qua mọi điều kiện là
                                  # GIẢI PHẪU CỦA NGƯỜI THẬT, không phải nhiễu: hai bên mày
                                  # người ta vốn dài ngắn khác nhau. Sau khi chia thêm
                                  # `lever_arm`, sàn brow tụt về 0.43% nên 5.0 lại rộng rãi.
                                  # AI NỚI NGƯỠNG SAU NÀY PHẢI TRẢ LỜI TRƯỚC MỘT CÂU: cổng này
                                  # đang đo SOLVER hay đang đo NGƯỜI? Nới vì mẫu người thật
                                  # lệch là biến cổng thành máy chứng nhận hiện trạng.
    "iris_px":             0.5,   # shape: RMS méo sau rigid; slider khác: dịch chuyển tuyệt đối
    "teeth_px":            0.5,
    "fold_pixels":         0.0,   # tuyệt đối không được có
    "preview_export_px":   1.0,   # ở khổ ảnh lớn
    "amp_ipd_pct_min":     1.0,   # sàn sống; feature nhỏ còn có spec theo tỉ lệ chính bộ phận
}

#: NGƯỠNG RIÊNG THEO NGUỒN ẢNH — phủ LÊN `GATES`, chỉ ghi khoá nào khác đi. Nhóm không có mặt
#: ở đây dùng nguyên `GATES`. HIỆN RỖNG — và đó là một KẾT QUẢ ĐO, không phải chỗ trống.
#:
#: LỊCH SỬ (02/08 sáng, thước cũ): từng có {"studio": {"symmetry_diff_pct": 25.0}} vì 11 ảnh
#: studio chính diện đo lệch L/R 12–20% trên trường SAU bảo vệ (temple 19.96 · cheekbone 19.95 ·
#: brow_tilt 15.98…), và 25.0 cố ý không đủ cao cho jaw 38.01 / v_shape 36.30 để giữ chuông
#: báo cháy. Điều tra cùng ngày (DIEU-TRA-JAW-VSHAPE.md) chứng minh chuông reo vì khói bếp của
#: chính hệ bảo vệ: toàn bộ bậc chênh nằm ở mask cắt lệch bên do tóc/đạo cụ che (r = 0.98 với
#: chênh hệ số cắt att L/R), còn dư lượng solver thật chỉ med 0.65/2.39% — VÀ hai quần thể
#: studio/FFHQ trùng nhau trên thước đó. Cổng 02/08 đợt 4 chấm thẳng dư lượng solver
#: (`symmetry_resid_pct` trong `GATES`), nên mục phủ studio hết lý do tồn tại: 25.0 không phải
#: bị nới — nó NGHỈ HƯU cùng thước cũ. Ai định thêm lại một mục phủ theo nguồn ở đây phải mang
#: theo phân bố đo được của chính nhóm đó, như 25.0 đã từng.
#: NGOẠI LỆ CÓ TÊN (quyết định Boss 27/09, cùng khuôn Eye Symmetry 166 ở `test_reshape_all`): trần RIÊNG cho đúng một cặp
#: (cổng, slider), KHÔNG nới cổng chung. `iris_px` của Eyeball Size (thước v3 — chỉ phần mống mắt NHÌN THẤY) còn dư
#: 0,591/0,598 px trên 180 ảnh ffhq ngoài holdout, TOÀN BỘ nằm trong dải mép mí 0,030 IPD cố ý (mống mắt xa mí đồng dạng
#: ≤ 0,004 px); thu dải về 0,010 thì mống 0,46 nhưng mí dịch 0,43 px trên mép mí ƯỚC LƯỢNG không đủ tin ⇒ Boss chọn giữ mí
#: đứng yên. Trần 0,65 = số đo + biên mỏng: phần dư phình quá thì vẫn đỏ; mọi slider khác vẫn 0,5.
NGOAI_LE_CO_TEN: dict[tuple[str, str], float] = {
    ("iris_px", "eyeball_size_l"): 0.65,
    ("iris_px", "eyeball_size_r"): 0.65,
}

GATE_BY_SOURCE: dict[str, dict] = {}

#: CỠ MẪU TỐI THIỂU để một dòng đối xứng được CHẤM. Dưới mức này, `verdict` in ra "n quá nhỏ —
#: không chấm" và bỏ qua — bỏ RA TIẾNG, không bỏ im lặng.
#:
#: VÌ SAO CÓ: mục đỏ #7 của bảng 02/08 là `synthetic eye_tilt.resid = 5.007`, vượt ngưỡng đúng
#: 0.007. Nó KHÔNG phải trung vị — nhóm synthetic chỉ có ĐÚNG MỘT ảnh chính diện, nên "trung vị"
#: ở đó là chính tấm ảnh ấy. Và tấm ấy là `syn_ffhq_03807__glasses`, tức bản DÁN KÍNH của
#: `ffhq_03807` vốn đã nằm trong nhóm ffhq — không phải mẫu độc lập, chỉ là cùng khuôn mặt đếm
#: thêm lần nữa. Một cái cổng bật đèn đỏ vì một tấm ảnh vượt 0.14% ngưỡng là cổng dạy người đọc
#: bỏ qua nó.
#:
#: 5 là cỡ nhỏ nhất mà trung vị còn chịu được một điểm ngoại lai (med của 5 điểm không đổi khi
#: một điểm bay đi bất kỳ đâu). Đây là ngưỡng ĐỌC BẢNG, không phải ngưỡng chất lượng — nhóm
#: nào bị bỏ qua vì thiếu ảnh thì việc phải làm là THÊM ẢNH, không phải nới `symmetry_resid_pct`.
SYM_MIN_N = 5


# =================================================================================================
# TIỆN ÍCH
# =================================================================================================

def fit(bgr: np.ndarray, long_edge: int) -> np.ndarray:
    h, w = bgr.shape[:2]
    k = long_edge / max(h, w)
    if abs(k - 1.0) < 1e-3:
        return bgr
    return cv2.resize(bgr, (max(round(w * k), 2), max(round(h * k), 2)),
                      interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC)


def scale_face(f: Face, k: float) -> Face:
    """
    Cùng một khuôn mặt, quy về ảnh đã co `k` lần — KHÔNG dò lại.

    Dò lại ở khổ khác sẽ ra landmark khác vài phần mười pixel, và phép đo 6 sẽ đo lẫn cả sai số
    của bộ dò lẫn sai số của phép warp. Co landmark bằng số học thì chỉ còn LẠI phép warp, đúng
    thứ cần đo.
    """
    return dataclasses.replace(
        f,
        pts=(f.pts * k).astype(np.float32),
        pts3=(f.pts3 * k).astype(np.float32),
        oval=(f.oval * k).astype(np.float32),
        ipd=float(f.ipd) * k,
        eye_l=(f.eye_l * k).astype(np.float32),
        eye_r=(f.eye_r * k).astype(np.float32),
        iris_r_px=float(f.iris_r_px) * k,
        regions={n: (v * k).astype(np.float32) for n, v in f.regions.items()},
    )


def _ident(shape: tuple[int, int]) -> tuple[np.ndarray, np.ndarray]:
    h, w = shape
    return (np.arange(w, dtype=np.float32)[None, :],
            np.arange(h, dtype=np.float32)[:, None])


#: BA HÀM ĐO DƯỚI ĐÂY (`field_of`, `measure_slider`, `measure_preview_export`) KHÔNG CÓ phiên bản
#: công thức mặc định — người gọi phải gọi TÊN bản mình đo. Mặc định «bản hiện hành» (2.4, 22/09)
#: làm mọi test gọi trần âm thầm đổi thứ nó đo ở mỗi lần nâng số: `test_face_size_keep_pullback`
#: đỏ như thế từ 22/09 tới lượt `run_all` 24/09 mới lộ. Bộ chạy `run()` giữ mặc định vì nó ĐÓNG
#: DẤU `recipe_version` vào kết quả (`baseline.accept` từ chối ứng viên thiếu dấu ấy).
def _recipe(version: int) -> int:
    if version not in PIPELINE_VERSIONS:
        raise ValueError(f"Unsupported corpus recipe version: {version}")
    return version


def field_of(shape, face: Face, p: ReshapeParams, t, mc: masks.MaskCache,
             *, recipe_version: int):
    """
    Trường dịch chuyển ĐÚNG như `warp()` thấy nó: sau hàng rào nền VÀ sau mask bảo vệ.

    `warp()` nhân toàn bộ ánh xạ với `keep`, ở đây nhân phần LỆCH với `keep` — hai phép đó bằng
    nhau về đại số (ident + (m − ident)·keep), và bản này khỏi phải dựng hai mảng ident cỡ ảnh.
    """
    recipe_version = _recipe(recipe_version)
    canonical = recipe_version >= PIPELINE_VERSION_HEADPOSE_CANONICAL
    mx, my, _ = reshape._grouped_protected_displacement(
        shape, face, p, t, mc,
        face_size_local=recipe_version >= PIPELINE_VERSION_FACE_SIZE_LOCAL,
        headpose_canonical=canonical,
        tail_subject=recipe_version >= PIPELINE_VERSION_BAN_8,
        eye_exact=recipe_version >= PIPELINE_VERSION_BAN_8)
    mx, my, _ = reshape.finalize_displacement(mx, my, face, p, headpose_canonical=canonical)
    ix, iy = _ident(shape)
    return mx - ix, my - iy


def raw_peak_of(shape, face: Face, p: ReshapeParams, t, mc: masks.MaskCache,
                *, recipe_version: int) -> float:
    """
    Đỉnh |d| của trường THÔ: lưới MLS resize lên khổ ảnh × `fade`, TRƯỚC `keep`/`occ`/`finalize`.

    Đây là ĐÚNG tầng mà `_grouped_protected_displacement` dựng trước khi nhân bảo vệ — cùng
    `normalize_params`, cùng contour, cùng phép resize INTER_CUBIC, cùng hộp `fade` (điều tra
    02/08 đã bóc tầng theo đúng đường này và đối chiếu khớp tới 0.001 px với `field_of`).
    KHÔNG giải MLS lần hai: `_group_grid_fields` memo theo đúng khoá mà `field_of` vừa dùng,
    nên gọi hàm này NGAY SAU `field_of` chỉ trả thêm tiền hai `cv2.resize` + một `hypot`.
    """
    p = reshape.normalize_params(p)
    h, w = shape
    fade, box = reshape._fade_field((h, w), face, t)
    by0, by1, bx0, bx1 = box
    groups = reshape._group_params(p)
    outline_curve = None
    if any(name == "outline" for name, _, _ in groups):
        outline_curve = reshape._estimated_outline_curve(face, mc)
    boundary_xy = None
    if any(name not in reshape._CURVE_GROUPS for name, _, _ in groups):
        boundary_xy = reshape._face_boundary_polyline(face, mc)
    tx = np.zeros((by1 - by0, bx1 - bx0), np.float32)
    ty = np.zeros_like(tx)
    for _name, _gp, low_x, low_y, _n in reshape._group_grid_fields(
            shape, face, p, t, outline_curve, boundary_xy,
            eye_exact=_recipe(recipe_version) >= PIPELINE_VERSION_BAN_8):
        tx += cv2.resize(low_x, (w, h),
                         interpolation=cv2.INTER_CUBIC)[by0:by1, bx0:bx1] * fade
        ty += cv2.resize(low_y, (w, h),
                         interpolation=cv2.INTER_CUBIC)[by0:by1, bx0:bx1] * fade
    return float(np.hypot(tx, ty).max()) if tx.size else 0.0


# =================================================================================================
# NGỮ CẢNH MỘT ẢNH — mọi thứ chỉ phụ thuộc ẢNH + MẶT, tính MỘT LẦN (luật 2 của repo)
# =================================================================================================

@dataclass
class ImageCtx:
    id: str
    bgr: np.ndarray
    face: Face
    t: object
    mc: masks.MaskCache
    protect: np.ndarray
    zone: np.ndarray            # 0 tóc · 1 mặt · 2 thân · 3 nền
    edge_dist: np.ndarray       # px tới đường da nhìn thấy gần nhất
    iris: np.ndarray            # bool
    teeth: np.ndarray | None    # bool
    face_w_px: float
    n_oval: int                 # số điểm điều khiển sinh từ viền mặt (phần đầu mảng src)
    ok: bool = True
    note: str = ""
    iris_parts: tuple[np.ndarray, ...] = field(default_factory=tuple)
    pf: object = None           # ProtectField, dựng LƯỜI ở lần đo slider đầu — không phải mọi
                                # đường gọi build_ctx đều cần envelope, và protect.field tự memo
                                # nên "dựng lười một lần" là đủ, không cần dựng trước
    #: Khoảng cách (IPD) từ mỗi pixel NỀN tới pixel không-nền gần nhất (mép chủ thể: tóc ∪ mặt ∪
    #: da thân); 0 ngoài nền. THƯỚC BẢN 3 của dải «nền sát silhouette» — xem `METRIC_VERSION`.
    #:
    #: VÌ SAO ĐỔI (26/09, Q1/E4): bản 2 đo dải ấy từ vòng OVAL MESH. Đúng khi chỉ mặt dịch và tóc
    #: bị ghim; từ 03/08 tóc đi theo mặt (quyết định sản phẩm, xem `GATES["hair_leak_pct"]`) và từ
    #: 04/08 đuôi trường kéo tóc đi tiếp, nên mép ĐANG DỊCH là mép TÓC/DA — mà vòng oval còn thụt
    #: 0,36–0,48 IPD vào trong mép da. Dò trên 6 ảnh calibration × 4 thanh (bản 7): pixel đỉnh
    #: `bg_peak` cách mép chủ thể 1–9 px (≤ 0,034 IPD) ở 19/24 ca, trong khi cách oval 0,45–0,91 IPD
    #: — tức thước bản 2 chấm nền KỀ mép tóc đang dịch, thứ trường liên tục buộc phải dời theo.
    #: KHÔNG nới gì: ngưỡng 2,0 và bề rộng dải `protect.BG_FADE_IN` giữ nguyên, chỉ đổi GỐC đo; và
    #: nền xa chủ thể vẫn bị chấm — bản 7 trên thước này vẫn đỏ (vd `ffhq_04686` `face_width_l` nền
    #: cách mép 0,45–0,7 IPD dịch 6,5 %IPD). Đối chứng: `tests/test_corpus_metric_v3_nen.py`.
    bg_dist: np.ndarray | None = None
    #: Phần NHÌN THẤY của từng đĩa `iris_parts`: đĩa ∩ vòng mi (16 điểm `anatomy.EYE_RING_*` theo
    #: đúng thứ tự khai — một vòng kín). THƯỚC BẢN 3 của `iris_px` cho `protect.IRIS_SCALES`.
    #:
    #: VÌ SAO (26/09, Q1/E4): đĩa bán kính `iris_r_px` là mống mắt MediaPipe khớp CẢ VÒNG TRÒN, kể
    #: cả phần khuất dưới mi (nhìn thấy chỉ 63–91 % đĩa trên 6 ảnh calibration). Eyeball Size phóng
    #: mống mắt TRONG khe mi và buộc bờ mi đứng yên (`anatomy.SPEC["eyeball_size_l"]`, dải mi của
    #: `reshape._eyeball_lid_rays`) — tức phần khuất là DA MI, đo được |d| ≤ 0,11 px ở +100. Khớp
    #: một phép đồng dạng xuyên qua phần đó là bắt da mi phải phóng theo: đúng hành vi hợp đồng bị
    #: chấm là méo (+100, 6 ảnh: cả đĩa 0,52–1,10 px → nhìn thấy 0,41–0,80 px). KHÔNG nới gì: cổng
    #: 0,5 giữ nguyên và phần nhìn thấy vẫn bị chấm TRỌN, kể cả dải mi. Đối chứng:
    #: `tests/test_corpus_metric_v3_iris.py`. Mọi slider khác vẫn đo trên cả đĩa như bản 2.
    iris_vis_parts: tuple[np.ndarray, ...] = field(default_factory=tuple)


ZONE_HAIR, ZONE_FACE, ZONE_BODY, ZONE_BG = 0, 1, 2, 3
ZONE_NAMES = ("hair", "face", "body", "bg")


def build_ctx(img_id: str, bgr_full: np.ndarray, t) -> ImageCtx | None:
    bgr = fit(bgr_full, WORK_LONG)
    faces = landmarks.detect(bgr, int(t.oval_points))
    if not faces:
        return None
    face = faces[0]
    h, w = bgr.shape[:2]
    mc = masks.MaskCache(bgr, face, t)

    # --- vùng loại trừ nhau ---
    zone = np.full((h, w), ZONE_BG, np.uint8)
    subject = np.zeros((h, w), np.float32)
    parse = mc.parse
    if parse is not None:
        skin_all = parse.alpha((h, w), classes=(faceparse.EP_SKIN, faceparse.EP_LEFT_BROW,
                                                faceparse.EP_RIGHT_BROW, faceparse.EP_LEFT_EYE,
                                                faceparse.EP_RIGHT_EYE, faceparse.EP_LIPS,
                                                faceparse.EP_TEETH),
                               guide=bgr, ipd=float(face.ipd))
        subject = np.maximum(subject, skin_all)

    # EasyPortrait đôi khi bỏ sót cổ, da trán/râu và toàn bộ da ở mặt nghiêng. Bản cũ gán mọi
    # pixel bị bỏ sót đó thành NỀN, nên điểm "bg peak" tệ nhất thực tế nằm trên cổ/da/râu. Dùng
    # thêm person-skin của MediaPipe; đây là nguồn production đã chạy cho protect, không phải
    # một nhãn bịa riêng để làm test xanh.
    skin_field = segment.segment(bgr)
    hair = None
    if skin_field is not None:
        near = (float((face.eye_l[0] + face.eye_r[0]) * 0.5 / max(w, 1)),
                float((face.eye_l[1] + face.eye_r[1]) * 0.5 / max(h, 1)))
        person_skin = skin_field.alpha((h, w), guide=bgr, include_body=True, near=near,
                                       ipd=float(face.ipd))
        subject = np.maximum(subject, person_skin)
        hair = cv2.resize(skin_field.hair, (w, h), interpolation=cv2.INTER_LINEAR)

    zone[subject > 0.5] = ZONE_BODY             # da NGOÀI viền mặt = cổ/ngực/tay
    inside = np.zeros((h, w), np.uint8)
    cv2.fillPoly(inside, [np.round(face.oval).astype(np.int32)], 1)
    zone[inside.astype(bool)] = ZONE_FACE
    if hair is None:
        hair = T.hair_alpha(bgr)
    if hair is not None:
        zone[hair > 0.5] = ZONE_HAIR            # TÓC THẮNG TẤT CẢ — xem docstring đầu file

    # --- đường da nhìn thấy được: da (kể cả cổ) chạm vào tóc hoặc nền ---
    subj = (subject > 0.5).astype(np.uint8) if subject.any() else inside
    k3 = np.ones((3, 3), np.uint8)
    edge = (cv2.dilate(subj, k3) - cv2.erode(subj, k3)).astype(bool)
    edge_dist = cv2.distanceTransform((~edge).astype(np.uint8), cv2.DIST_L2, 3).astype(np.float32)

    # --- mống mắt: 468–477 là 2×5 điểm mống mắt của MediaPipe refine-landmarks ---
    iris = np.zeros((h, w), np.uint8)
    iris_parts = []
    if len(face.pts) >= 478:
        for c in (face.pts[468:473].mean(0), face.pts[473:478].mean(0)):
            part = np.zeros((h, w), np.uint8)
            cv2.circle(part, (int(round(c[0])), int(round(c[1]))),
                       max(int(round(face.iris_r_px)), 2), 1, -1)
            iris = np.maximum(iris, part)
            iris_parts.append(part.astype(bool))
    teeth = None
    if parse is not None:
        teeth = parse.alpha((h, w), classes=faceparse.EP_TEETH, guide=bgr,
                            ipd=float(face.ipd)) > 0.5
        if teeth.sum() < 20:
            teeth = None                        # miệng ngậm — không có gì để đo, đừng bịa số

    ff = masks.FaceFrame(face)
    face_w = float(ff.oval[:, 0].max() - ff.oval[:, 0].min()) * float(face.ipd)

    bg_dist = (cv2.distanceTransform((zone == ZONE_BG).astype(np.uint8), cv2.DIST_L2, 5)
               / max(float(face.ipd), 1e-6)).astype(np.float32)

    return ImageCtx(id=img_id, bgr=bgr, face=face, t=t, mc=mc, bg_dist=bg_dist,
                    protect=mc.protect.astype(np.float32), zone=zone, edge_dist=edge_dist,
                    iris=iris.astype(bool), teeth=teeth, face_w_px=max(face_w, 1.0),
                    n_oval=len(anatomy.OVAL_ORDER),
                    note="" if (parse is not None or skin_field is not None)
                    else "không có segmenter — zone thô hơn",
                    iris_parts=tuple(iris_parts),
                    iris_vis_parts=iris_visible(iris_parts, face.pts, (h, w)))


def iris_visible(parts, pts: np.ndarray, shape: tuple[int, int]) -> tuple[np.ndarray, ...]:
    """Mỗi đĩa ∩ vòng mi CHỨA nó (vòng nào giao đĩa nhiều hơn) — xem `ImageCtx.iris_vis_parts`."""
    if len(pts) < 478 or not parts:
        return ()
    rings = []
    for ring in (anatomy.EYE_RING_L, anatomy.EYE_RING_R):
        m = np.zeros(shape, np.uint8)
        cv2.fillPoly(m, [np.round(np.asarray(pts)[list(ring)]).astype(np.int32)], 1)
        rings.append(m.astype(bool))
    return tuple(p & max(rings, key=lambda m: int((m & p).sum())) for p in parts)


# =================================================================================================
# ĐO MỘT SLIDER
# =================================================================================================

def _rigid_residual(dx: np.ndarray, dy: np.ndarray, region: np.ndarray,
                    allow_scale: bool = False) -> float:
    """
    RMS méo còn lại sau phép quay + tịnh tiến tốt nhất trong `region`.

    `allow_scale=True` cho thêm MỘT hệ số phóng đều (Procrustes đồng dạng / Umeyama) — thước của
    nhóm `IRIS_SCALED`. Hệ số tối ưu đóng: s = tr(Σ) / Σ‖src − tâm‖², với Σ là các giá trị kỳ dị
    của ma trận hiệp biến SAU khi đã sửa dấu phản xạ. Mặc định False ⇒ trùng bit với bản trước.
    """
    yy, xx = np.nonzero(region)
    if len(xx) < 3:
        return 0.0
    src = np.stack([xx, yy], axis=1).astype(np.float64)
    dst = src + np.stack([dx[region], dy[region]], axis=1)
    src_c, dst_c = src.mean(axis=0), dst.mean(axis=0)
    u, sv, vt = np.linalg.svd((src - src_c).T @ (dst - dst_c))
    rot = u @ vt
    if np.linalg.det(rot) < 0.0:
        u[:, -1] *= -1.0
        sv = sv.copy()
        sv[-1] *= -1.0
        rot = u @ vt
    scale = 1.0
    if allow_scale:
        scale = float(sv.sum() / max(float(((src - src_c) ** 2).sum()), 1e-12))
    fitted = (src - src_c) @ rot * scale + dst_c
    err = np.linalg.norm(dst - fitted, axis=1)
    return float(np.sqrt(np.mean(err * err)))


def measure_slider(ctx: ImageCtx, slider: str, value: float = SLIDER_MAX,
                   *, recipe_version: int) -> dict:
    h, w = ctx.bgr.shape[:2]
    p = ReshapeParams(**{slider: value})
    dx, dy = field_of((h, w), ctx.face, p, ctx.t, ctx.mc, recipe_version=recipe_version)
    d = np.hypot(dx, dy)
    tot = float(d.sum())
    ipd = float(ctx.face.ipd)

    r: dict = {"slider": slider, "value": value,
               "max_px": float(d.max()), "sum_px": tot,
               "amp_ipd_pct": float(d.max()) / ipd * 100.0}

    # --- 1. rò vào tóc / nền ---
    #
    # HAI con số cho mỗi vùng, và cần cả hai:
    #   *_leak_pct   tỉ trọng của Σ|d| — "bao nhiêu phần công biến dạng rơi vào đây".
    #                Nó bị chi phối bởi DIỆN TÍCH: nền rộng gấp nhiều lần khuôn mặt nên chỉ
    #                cần mỗi pixel nhúc nhích một chút là tỉ trọng đã lớn.
    #   *_peak_ipd   max|d| trong vùng, theo %IPD — "chỗ tệ nhất trong vùng dịch bao xa".
    #                Nó KHÔNG quan tâm diện tích, nên nó mới là thứ nói được người xem có
    #                nhìn thấy hay không.
    # Báo một số mà bỏ số kia là mở đường cho hai kiểu đọc sai ngược nhau.
    if r["max_px"] < DEAD_PX:
        # Slider CHẾT — xem `DEAD_PX`. Σ|d| lúc này là nhiễu float, và chia cho nó ra tỉ lệ
        # ngẫu nhiên trông y như một phát hiện. Trả None: "không đo được" khác hẳn "bằng 0".
        for zn in ZONE_NAMES:
            r[f"{zn}_leak_pct"] = r[f"{zn}_peak_ipd"] = None
    else:
        owned_hair = None
        # MỌI slider được trừ tóc-trong-envelope, không riêng eyebrows/forehead nữa (02/08 đợt
        # 4). `hair_leak_pct` từ đây đếm đúng "TÓC XA" — tóc NGOÀI miền giải phẫu của slider,
        # cùng định nghĩa rò thật mà audit engine (`protect`) đã chốt. Tóc phủ TRÊN chính vùng
        # giải phẫu (lọn che thái dương, rèm tóc dọc má) đi theo mặt là HÀNH VI THIẾT KẾ — ghim tóc
        # mà kéo da thì hở khe ngay chân tóc. Đếm hành vi đó vào "rò" đã sinh 5 vi phạm giả: ffhq
        # temple_l med 19.57 trong khi tóc-xa thật chỉ med 0.018% / max 0.124% trên đủ 44 ảnh
        # (DIEU-TRA-HAIR-LEAK.md §1.2). CHỌN mở rộng cơ chế `owned_hair` sẵn có thay vì viết một phép đếm
        # far-hair thứ hai: cùng một đường mã cho MỌI slider thì hai nhóm không thể trôi
        # khỏi nhau, phần trong-envelope vẫn LƯU ra `owned_hair_motion_pct` (không mất thông
        # tin), và ngưỡng env ≥ 0.05 giữ nguyên của metrics — audit protect dùng 0.5, nhưng
        # chính phân bố 0.018/0.124% ở trên đo bằng 0.05 nên 0.05 mới là con số có căn cứ ở
        # đây, và nó NGHIÊM hơn (envelope hẹp hơn thì tóc "xa" nhiều hơn).
        try:
            if ctx.pf is None:
                # Dựng lười MỘT lần cho cả ảnh: `protect.field` memo theo nội dung ảnh nhưng
                # riêng phép băm chữ ký đã 2 ms × mỗi slider — giữ tham chiếu trên ctx cho rẻ.
                ctx.pf = protect.field(ctx.bgr, ctx.face, ctx.t, parse=ctx.mc.parse)
            env = ctx.pf.envelope(slider)
            owned_hair = cv2.resize(
                np.asarray(env, np.float32), (w, h), interpolation=cv2.INTER_LINEAR,
            ) >= 0.05
        except Exception:
            owned_hair = None   # thiếu model/segmenter: lùi về đếm CẢ tóc như trước 02/08 —
                                # thô hơn nhưng không bịa số; `note` của ctx đã tự khai
        for zi, zn in enumerate(ZONE_NAMES):
            sel = ctx.zone == zi
            if zi == ZONE_HAIR and owned_hair is not None:
                # Tóc TRONG envelope là feature đi theo mặt (sàn thích ứng của protect), ghi
                # riêng để không mất thông tin. `hair_leak_pct` chỉ còn TÓC XA — nền hiện đo
                # med 0.018%, nên một hồi quy kéo-lây-tóc-đầu thật sẽ nổi lên hàng trăm lần
                # nền, trong khi kiểu tóc của quần thể ảnh không còn quyết định con số.
                r["owned_hair_motion_pct"] = (
                    float(d[sel & owned_hair].sum()) / tot * 100.0 if tot > 1e-9 else 0.0
                )
                sel = sel & ~owned_hair
            r[f"{zn}_leak_pct"] = float(d[sel].sum()) / tot * 100.0 if tot > 1e-9 else 0.0
            peak_sel = sel
            if zi == ZONE_BG:
                # Dải nền sát silhouette PHẢI tham gia để lấp chỗ mặt vừa thu/gọt. Gọi cực đại
                # ở dải đó là "rò nền" sẽ kết tội đúng chuyển động cần thiết. Gate nền chỉ đo từ
                # BG_FADE_IN trở ra; peak sát mặt vẫn lưu riêng để audit nhưng không dùng làm cổng.
                # Thước bản 3: đo từ MÉP CHỦ THỂ (`ctx.bg_dist`), không từ oval — xem `ImageCtx`.
                near = sel & (ctx.bg_dist < protect.BG_FADE_IN)
                peak_sel = sel & (ctx.bg_dist >= protect.BG_FADE_IN)
                r["bg_near_peak_ipd"] = (
                    float(d[near].max()) / ipd * 100.0 if near.any() else 0.0
                )
                far_oval = sel & (reshape._guard_distance((h, w), ctx.face) >= protect.BG_FADE_IN)
                r["bg_peak_oval_ipd"] = (       # định nghĩa bản 2 — chẩn đoán, KHÔNG cổng
                    float(d[far_oval].max()) / ipd * 100.0 if far_oval.any() else 0.0
                )
            r[f"{zn}_peak_ipd"] = (
                float(d[peak_sel].max()) / ipd * 100.0 if peak_sel.any() else 0.0
            )

    # --- 3 (nửa per-slider): dư lượng solver cho phép đo đối xứng ---
    #
    # Trường SAU bảo vệ đo hình học vật che của TẤM ẢNH: `keep`×`occ` có nhiệm vụ cắt đúng bên
    # có tóc xoã/đạo cụ/tay, nên lệch L/R của `.max_px` không nói gì về solver (phần lệch thêm
    # sau mask tương quan r = 0.98 với chênh hệ số cắt att L/R — DIEU-TRA-JAW-VSHAPE.md §4).
    # Thứ solver PHẢI chịu trách nhiệm là trường THÔ chia hệ số bù tư thế đã khai báo từng bên
    # (`pose_gain`) — phần dư sau phép chia đó mới là thứ một patch MLS có thể làm hỏng, và nền
    # hiện tại của nó là 0.47–2.39% nên hồi quy 5% sẽ nổi ngay.
    #
    # VÀ CHIA THÊM CÁNH TAY ĐÒN — sửa 02/08 đợt 6. ĐÂY LÀ ĐỔI THƯỚC, KHÔNG PHẢI ĐỔI ENGINE:
    # không một dòng nào trong `retouch/` đổi hành vi, `raw_max_px` khớp bản cũ tới 1e-3.
    #
    # Lỗi cũ, nói bằng hệ quả: bốn slider `mode="rotate"` khai biên độ bằng ĐỘ (`unit="deg"`)
    # nhưng cổng so hai bên bằng PIXEL. Quay cùng 8° quanh đầu mày, nửa mặt xa có mày ngắn hơn
    # nên đuôi mày đi được ít pixel hơn — đó là phép quay ĐÚNG (quãng đường tỉ lệ bán kính), thế
    # mà cả phần rút ngắn ấy rơi thẳng vào "dư lượng solver". Cổng kêu đỏ trong khi ẢNH KHÔNG SAI:
    # hồi quy `resid brow_tilt = 1.084 × (chênh cánh tay đòn %) − 0.243`, R² = 0.902, hệ số ~1.0
    # ⇒ dư lượng CHÍNH LÀ phần rút ngắn, không phải cái gì khác. r(yaw, resid) = −1.00.
    #
    # `anatomy.lever_arm` trả 1.0 cho 44/48 slider ⇒ 11 cặp `contour` + nhóm `blob` phải khớp
    # 1e-3 với bản đo trước; đó là điều kiện kiểm rằng thay đổi này KHÔNG rò ra ngoài `rotate`.
    #
    # CHỖ MÙ: chia cho cánh tay đòn làm cổng mù trước lỗi CỤT TẬP ĐIỂM (cắt 4/14 điểm `moving`
    # của `brow_tilt_r` → thước cũ 19.29%, thước mới 0.31%), vì tử số và mẫu số cùng co. Không
    # bịt được bằng ngưỡng thống kê ở đây; bịt bằng BẤT BIẾN SPEC trong
    # `tests/test_reshape_spec_symmetry.py` (rẻ hơn, tất định, bắt được cả ca cụt-2-điểm). Gỡ
    # test đó là mở lại lỗ — và đó đúng loại lỗi repo đã từng có (`brow_height_r` chết vì
    # `face.pts[::12]`, xem ghi chú `why` của `brow_height_l` trong anatomy.py).
    if slider in PAIRED_SLIDERS and r["max_px"] >= DEAD_PX and _frontal(ctx.face):
        raw = raw_peak_of((h, w), ctx.face, p, ctx.t, ctx.mc, recipe_version=recipe_version)
        _, hag = anatomy.pose_gain(ctx.face, slider)
        lev = anatomy.lever_arm(ctx.face, slider)   # 1.0 với mọi spec không quay
        r["raw_max_px"] = raw                       # đỉnh trường thô (chẩn đoán)
        r["pose_hag"] = hag                         # bù tư thế ĐÃ KHAI BÁO của bên này
        r["lever_arm"] = lev                        # cánh tay đòn CHIẾU (chẩn đoán; 1.0 nếu không quay)
        # dư lượng solver: thô ÷ bù khai báo ÷ cánh tay đòn ⇒ đơn vị là TỈ LỆ GÓC ĐẠT ĐƯỢC,
        # đúng đơn vị mà spec quay khai (`unit="deg"`), thay vì pixel.
        r["resid_max_px"] = raw / max(hag, 1e-6) / lev
        # `att` = đỉnh-sau-mask ÷ đỉnh-thô: đọc cạnh `.max_px` per-image để biết mask cắt bên
        # nào bao nhiêu (báo cáo điều tra dùng đúng cặp số này để chỉ mặt vật che từng ảnh).
        r["att"] = r["max_px"] / raw if raw > 1e-9 else None

    # --- 4. mống mắt / răng sau bảo vệ ---
    # Shape slider của mắt được phép quay/tịnh tiến iris như một khối, nhưng không được làm nó
    # thành ellipse hay gợn. Placement/global phải kéo cả bộ phận đi cùng. Chỉ slider không sở
    # hữu bộ phận mới có hợp đồng "đứng yên tuyệt đối".
    #
    # BA RỌ, xét theo thứ tự này (thước phiên bản 2 — xem `METRIC_VERSION`):
    #   · `HEADPOSE`                     giữ HÌNH (rigid) + PHẢI đi theo; răng đi theo, không chấm
    #   · `protect.IRIS_MASK_RELEASED`   giữ HÌNH — rigid, riêng `IRIS_SCALED` thì đồng dạng
    #   · còn lại                        đứng yên tuyệt đối
    # `iris_follow_px`/`teeth_follow_px` CHỈ ghi cho Head Pose: với mọi slider khác, «đi theo» đã
    # có gate riêng ở bộ kiểm §1.5 và ghi thêm ở đây là thêm 2 × 71 khoá không ai đọc.
    head = slider in HEADPOSE
    if head or slider in protect.IRIS_MASK_RELEASED:
        parts = ctx.iris_parts or ((ctx.iris,) if ctx.iris.any() else ())
        scaled = slider in IRIS_SCALED
        if slider in protect.IRIS_SCALES and ctx.iris_vis_parts:
            # Thước bản 3: chỉ phần NHÌN THẤY phải đồng dạng; phần khuất là da mi, phải ĐỨNG YÊN —
            # ghi riêng `iris_lid_px` (chẩn đoán) để hợp đồng ấy không mất dấu. Xem `ImageCtx`.
            r["iris_lid_px"] = max((float(d[p & ~v].max()) for p, v in
                                    zip(ctx.iris_parts, ctx.iris_vis_parts) if (p & ~v).any()),
                                   default=0.0)
            parts = ctx.iris_vis_parts
        r["iris_px"] = max((_rigid_residual(dx, dy, part, allow_scale=scaled) for part in parts),
                           default=0.0)
    else:
        r["iris_px"] = float(d[ctx.iris].max()) if ctx.iris.any() else 0.0
    has_teeth = ctx.teeth is not None and ctx.teeth.any()
    r["teeth_px"] = (
        float(d[ctx.teeth].max())
        if (not head and slider not in protect.TEETH_FOLLOWS and has_teeth)
        else None
    )
    if head:
        r["iris_follow_px"] = float(d[ctx.iris].max()) if ctx.iris.any() else None
        r["teeth_follow_px"] = float(d[ctx.teeth].max()) if has_teeth else None

    # --- 5. fold-over ---
    act = d > 0.05
    if act.any():
        # Jacobian của ánh xạ NGHỊCH (đích→nguồn). Đồng nhất ⇒ det = 1. det ≤ 0 = gấp mép.
        gyx, gxx = np.gradient(dx)
        gyy, gxy = np.gradient(dy)
        det = (1.0 + gxx) * (1.0 + gyy) - gxy * gyx
        bad = act & (det <= 0.0)
        r["fold_pixels"] = int(bad.sum())
        r["fold_pct_of_active"] = float(bad.sum()) / float(act.sum()) * 100.0
        r["jac_min"] = float(det[act].min())
    else:
        r["fold_pixels"], r["fold_pct_of_active"], r["jac_min"] = 0, 0.0, 1.0

    # --- 2. sai số biên da (chỉ slider gọt viền) ---
    if slider in M.CONTOUR_SLIDERS:
        # Production dùng line integral của spline viền. Đo midpoint của đúng các đoạn line
        # đầu tiên, không dựng lại point-controls đã bị bỏ khỏi đường production.
        outline = next((gp for name, gp, flag in reshape._group_params(p)
                        if name == "outline" and flag), None)
        if outline is None:
            src = dst = np.zeros((0, 2), np.float32)
            n = 0
        else:
            curve = reshape._estimated_outline_curve(ctx.face, ctx.mc)
            src, dst, _ = reshape._line_handle_samples(
                ctx.face, outline, "outline", curve,
            )
            n = max(len(src) - 32, 0)  # 32 mẫu cuối là cage đứng yên, không phải silhouette
        moving = np.linalg.norm(dst[:n] - src[:n], axis=1) > 1e-3
        pts = src[:n][moving]
        if len(pts):
            xi = np.clip(np.round(pts[:, 0]).astype(int), 0, w - 1)
            yi = np.clip(np.round(pts[:, 1]).astype(int), 0, h - 1)
            # Jaw–neck KHÔNG có một cạnh ảnh: da mặt nối liền da cổ. `edge_dist` của subject
            # khi đó chạy ra ve áo/cổ và báo sai 17–22% dù line nằm đúng hàm. Authority của
            # production là `estimated_full` (visible ở nơi đo được, anatomy prior ở nơi bị
            # che hoặc nối cổ), nên đo spline production so với đúng authority đó.
            model = np.zeros((h, w), np.uint8)
            authority = curve if curve is not None else np.asarray(ctx.face.oval, np.float32)
            if len(authority) >= 3:
                cv2.polylines(
                    model, [np.round(authority).astype(np.int32)],
                    True, 1, 1, cv2.LINE_8,
                )
            e = cv2.distanceTransform(1 - model, cv2.DIST_L2, 3)[yi, xi]
            near = np.ones(len(e), bool)
            r["moving_oval_pts"] = int(len(pts))
            r["no_edge_frac"] = 0.0
            if near.any():
                en = e[near] / ctx.face_w_px * 100.0
                r["skin_edge_err_mean"] = float(en.mean())
                r["skin_edge_err_p95"] = float(np.percentile(en, 95))
            else:
                r["skin_edge_err_mean"] = r["skin_edge_err_p95"] = None
        else:
            # KHÔNG có điểm điều khiển nào trên viền mặt bị dịch: slider chết hoặc chỉ tác động
            # lên điểm bên trong. Ghi ra rõ ràng — đây là một PHÁT HIỆN, không phải thiếu dữ liệu.
            r["moving_oval_pts"] = 0
            r["no_edge_frac"] = None
            r["skin_edge_err_mean"] = r["skin_edge_err_p95"] = None
    return r


# =================================================================================================
# ĐO CẢ ẢNH
# =================================================================================================

def measure_preview_export(ctx: ImageCtx, p: ReshapeParams,
                           *, recipe_version: int) -> dict:
    """
    Phép đo 6. Chạy grouped + protected production field ở khổ xem trước và khổ "xuất",
    so tại 478 landmark.

    Quy về PIXEL CỦA ẢNH LỚN: đó là đơn vị mà người dùng nhìn thấy sai lệch. Trường dịch chuyển
    định nghĩa theo IPD nên nó PHẢI co giãn tuyến tính; mọi phần dư là lỗi của phép resample lưới.
    """
    h, w = ctx.bgr.shape[:2]
    recipe_version = _recipe(recipe_version)
    source_long = max(h, w)
    preview_long = min(PREVIEW_LONG, source_long)
    if preview_long == source_long:
        # Corpus FFHQ làm việc ở 1024px. App KHÔNG phóng nó lên 1600 rồi lại gọi đó là preview:
        # `maxSize` là trần, không phải kích thước bắt buộc. Preview và export của ảnh 1024 vì
        # thế là cùng một raster; phép đo 700→1024 cũ đã tự tạo ra một lỗi không tồn tại trong app.
        return {"preview_export_mean_px": 0.0,
                "preview_export_max_px": 0.0,
                "preview_long_edge": source_long, "export_long_edge": source_long,
                "recipe_version": recipe_version}

    k = preview_long / source_long
    ph, pw = max(round(h * k), 2), max(round(w * k), 2)
    fs = scale_face(ctx.face, k)

    small = cv2.resize(ctx.bgr, (pw, ph), interpolation=cv2.INTER_AREA)
    mc_small = masks.MaskCache(small, fs, ctx.t)
    dx1, dy1 = field_of((h, w), ctx.face, p, ctx.t, ctx.mc, recipe_version=recipe_version)
    dx0, dy0 = field_of((ph, pw), fs, p, ctx.t, mc_small, recipe_version=recipe_version)

    q = ctx.face.pts
    xi = np.clip(np.round(q[:, 0]).astype(int), 0, w - 1)
    yi = np.clip(np.round(q[:, 1]).astype(int), 0, h - 1)
    xj = np.clip(np.round(q[:, 0] * k).astype(int), 0, pw - 1)
    yj = np.clip(np.round(q[:, 1] * k).astype(int), 0, ph - 1)

    ex = dx1[yi, xi] - dx0[yj, xj] / k
    ey = dy1[yi, xi] - dy0[yj, xj] / k
    e = np.hypot(ex, ey)
    return {"preview_export_mean_px": float(e.mean()),
            "preview_export_max_px": float(e.max()),
            "preview_long_edge": preview_long, "export_long_edge": source_long,
            "recipe_version": recipe_version}


#: Preset "gây căng" cho phép đo 6: nhiều slider cùng lúc, mỗi nhóm một cái. Một slider đơn lẻ
#: cho trường dịch chuyển quá hiền để lộ ra lỗi lưới; cộng dồn thì lỗi cũng cộng dồn.
STRESS = ReshapeParams(jaw_l=100, jaw_r=100, chin_length=80, forehead_height=-70,
                       eye_size_l=60, nose_width=-80, mouth_width=70)


def measure_image(ctx: ImageCtx, sliders: list[str] | None = None,
                  do_preview: bool = True,
                  *, recipe_version: int = PIPELINE_VERSION_CURRENT) -> dict:
    recipe_version = _recipe(recipe_version)
    out: dict = {"recipe_version": recipe_version, "id": ctx.id, "shape": list(ctx.bgr.shape[:2]),
                 "ipd_px": float(ctx.face.ipd), "face_w_px": ctx.face_w_px,
                 "yaw_deg": float(ctx.face.yaw * T.DEG),
                 "roll_deg": float(ctx.face.roll * T.DEG),
                 "note": ctx.note, "sliders": {}}
    for s in (sliders or ALL_SLIDERS):
        out["sliders"][s] = measure_slider(ctx, s, recipe_version=recipe_version)
    if do_preview:
        out.update(measure_preview_export(ctx, STRESS, recipe_version=recipe_version))

    # --- 3. đối xứng: CHỈ trên ảnh chính diện ---
    frontal = _frontal(ctx.face)
    out["frontal"] = frontal
    sym = {}
    if frontal:
        for base, (a, b) in M.pairs().items():
            ra, rb = out["sliders"].get(a), out["sliders"].get(b)
            if not ra or not rb:
                continue
            # `.max_px`/`.sum_px`: trường SAU bảo vệ — GIỮ làm chẩn đoán per-image (đọc kèm
            # `att` của từng bên), KHÔNG còn làm cổng từ 02/08 đợt 4 — xem `verdict`.
            for what in ("max_px", "sum_px"):
                va, vb = ra[what], rb[what]
                m = max(va, vb)
                sym[f"{base}.{what}"] = (abs(va - vb) / m * 100.0) if m > 1e-9 else 0.0
            # `.resid`: DƯ LƯỢNG SOLVER — thước mà cổng chấm. Thiếu một bên (slider chết) thì
            # không có khoá: "không đo được" khác "bằng 0", cùng lý với `DEAD_PX`.
            va, vb = ra.get("resid_max_px"), rb.get("resid_max_px")
            if va is not None and vb is not None:
                m = max(va, vb)
                sym[f"{base}.resid"] = (abs(va - vb) / m * 100.0) if m > 1e-9 else 0.0
    out["symmetry_diff_pct"] = sym
    return out


# =================================================================================================
# CHẠY CẢ CORPUS
# =================================================================================================

def _load_ctx(e: M.Entry, t) -> ImageCtx | None:
    bgr = core.imread(str(e.abspath()))
    if bgr is None:
        return None
    return build_ctx(e.id, bgr, t)


def run(entries: list[M.Entry], *, sliders: list[str] | None = None,
        allow_holdout: bool = False, progress: bool = True,
        recipe_version: int = PIPELINE_VERSION_CURRENT) -> dict:
    """
    Đo toàn bộ `entries`.

    TỪ CHỐI ảnh holdout trừ khi `allow_holdout=True`. Đây là chỗ duy nhất cưỡng chế được luật
    "holdout không bao giờ dùng để chỉnh": nếu chỉ ghi trong tài liệu thì nó sẽ bị vi phạm vào
    một buổi chiều nào đó mà không ai nhớ ra.
    """
    recipe_version = _recipe(recipe_version)
    if not allow_holdout:
        skipped = [e.id for e in entries if e.split == "holdout"]
        entries = [e for e in entries if e.split != "holdout"]
    else:
        skipped = []

    t = tuning.EngineTuning()
    res, bad = [], []
    t0 = time.time()
    for i, e in enumerate(entries):
        try:
            ctx = _load_ctx(e, t)
        except Exception as ex:
            bad.append((e.id, repr(ex)))
            continue
        if ctx is None:
            bad.append((e.id, "không dò được mặt"))
            continue
        try:
            r = measure_image(ctx, sliders, recipe_version=recipe_version)
        except Exception as ex:
            bad.append((e.id, repr(ex)))
            continue
        r["split"], r["evidence"], r["source"] = e.split, e.evidence, e.source
        r["tags"] = e.tags
        res.append(r)
        if progress and (i + 1) % 10 == 0:
            print(f"  {i + 1}/{len(entries)}  ({time.time() - t0:.0f}s)", flush=True)

    # Gộp HAI bảng, không phải một.
    #
    # `aggregate`          = trung vị trên TOÀN BỘ ảnh đã đo (calibration + validation).
    # `aggregate_validation` = trung vị chỉ trên tập validation.
    #
    # VÌ SAO PHẢI CÓ BẢNG THỨ HAI: bộ kiểm hồi quy (`tests/test_reshape_regression.py` tầng 3)
    # chỉ đo 128 ảnh validation — đo cả 396 ảnh mất 50 phút, không ai chạy nổi mỗi lần sửa code.
    # Nhưng trung vị của 128 ảnh KHÁC trung vị của 396 ảnh dù engine y hệt, nên đem hai con số
    # đó so nhau là so táo với cam. ĐO ĐƯỢC ngày 01/08/2026: lấy đúng 128 ảnh validation TRÍCH
    # TỪ CHÍNH lần chạy vừa chốt mốc rồi so với mốc 396 ảnh ra 54 "hồi quy" + 103 "cải thiện" —
    # trong khi giữa hai con số ấy engine không đổi một dòng nào. Đó là lý do bộ kiểm đỏ suốt
    # từ 29/07 mà không ai chỉ ra được hồi quy thật nào.
    # Lưu sẵn bảng validation vào mốc để tầng 3 so ĐÚNG TẬP với ĐÚNG TẬP.
    # ── ĐIỀU KIỆN ĐO, để `baseline.compare` TỪ CHỐI so hai bảng không cùng điều kiện ───────────
    # `metric_version`   thước nào (xem `METRIC_VERSION`).
    # `sliders_known`    mọi trường `ReshapeParams` LÚC ĐO — nhờ nó `compare` phân biệt «slider ĐÃ
    #                    NGHỈ HƯU» (mốc 02/08 còn `eye_distance`, tách đôi 04/08 ⇒ bị báo oan
    #                    «slider BIẾN MẤT») với «slider còn sống mà lượt này không đo».
    # `image_ids_sha1*`  dấu vân tay của ĐÚNG tập ảnh đã đo. Cùng số ảnh nhưng KHÁC ảnh là cách
    #                    dễ nhất để «cải thiện» một trung vị mà không sửa gì; số ảnh thôi thì
    #                    không bắt được (`accept` chỉ chặn ÍT ảnh hơn).
    import hashlib

    def _ids(rows: list[dict]) -> str:
        return hashlib.sha1("\n".join(sorted(r["id"] for r in rows)).encode()).hexdigest()

    val_rows = [r for r in res if r.get("split") == "validation"]
    return {"work_long_edge": WORK_LONG, "slider_value": SLIDER_MAX,
            "metric_version": METRIC_VERSION, "recipe_version": recipe_version,
            "sliders_known": list(ALL_SLIDERS),
            "image_ids_sha1": _ids(res), "image_ids_sha1_validation": _ids(val_rows),
            # Ghi CẢ ngưỡng riêng theo nguồn cạnh ngưỡng chung: file kết quả phải tự giải thích
            # được bảng verdict của chính nó, không bắt người đọc đi tra phiên bản mã lúc đo.
            "gates": GATES, "gate_by_source": GATE_BY_SOURCE,
            "seconds": round(time.time() - t0, 1),
            "n_images": len(res), "failed": bad,
            "holdout_skipped": len(skipped), "allow_holdout": allow_holdout,
            "images": res, "aggregate": aggregate(res),
            "aggregate_by_source": {s: aggregate([r for r in res if r.get("source") == s])
                                    for s in sorted({r.get("source") for r in res
                                                     if r.get("source")})},
            "n_validation": sum(1 for r in res if r.get("split") == "validation"),
            "aggregate_validation": aggregate([r for r in res
                                               if r.get("split") == "validation"])}


def aggregate(images: list[dict]) -> dict:
    """
    Gộp theo SLIDER — đây mới là bảng mà người sửa engine đọc.

    Dùng TRUNG VỊ và p95, không dùng trung bình: một ảnh mà bộ dò tóc hỏng sẽ kéo trung bình
    của cả bảng, còn trung vị thì đứng yên. p95 mới là thứ người dùng gặp phải.
    """
    if not images:
        return {}
    keys = ["max_px", "amp_ipd_pct", "hair_leak_pct", "bg_leak_pct", "face_leak_pct",
            "body_leak_pct", "hair_peak_ipd", "bg_peak_ipd", "bg_peak_oval_ipd", "face_peak_ipd",
            "skin_edge_err_mean", "skin_edge_err_p95",
            "iris_px", "iris_lid_px", "teeth_px", "fold_pixels", "no_edge_frac",
            "iris_follow_px", "teeth_follow_px"]
    agg: dict = {}
    names = sorted({s for im in images for s in im["sliders"]})
    for s in names:
        row: dict = {"n": 0}
        for k in keys:
            v = [im["sliders"][s].get(k) for im in images if s in im["sliders"]]
            v = [x for x in v if x is not None and np.isfinite(x)]
            if not v:
                continue
            row[f"{k}_med"] = float(np.median(v))
            row[f"{k}_p95"] = float(np.percentile(v, 95))
            row["n"] = max(row["n"], len(v))
        row["dead_on_all"] = all(im["sliders"][s]["max_px"] < DEAD_PX
                                 for im in images if s in im["sliders"])
        row["dead_frac"] = float(np.mean([im["sliders"][s]["max_px"] < DEAD_PX
                                          for im in images if s in im["sliders"]]))
        agg[s] = row

    front = [im for im in images if im.get("frontal")]
    symk = sorted({k for im in front for k in im.get("symmetry_diff_pct", {})})
    # GHI CẢ `n`. Không phải trang trí: `verdict` từ 02/08 đợt 6 TỪ CHỐI chấm dòng đối xứng có
    # n < SYM_MIN_N, và nó không thể từ chối cái nó không nhìn thấy. Xem `SYM_MIN_N`.
    agg["_symmetry"] = {}
    for k in symk:
        v = [im["symmetry_diff_pct"][k] for im in front if k in im["symmetry_diff_pct"]]
        agg["_symmetry"][k] = {"med": float(np.median(v)), "p95": float(np.percentile(v, 95)),
                               "n": len(v)}
    agg["_n_frontal"] = len(front)
    pe = [im["preview_export_max_px"] for im in images if "preview_export_max_px" in im]
    if pe:
        agg["_preview_export"] = {"med": float(np.median(pe)), "p95": float(np.percentile(pe, 95)),
                                  "max": float(np.max(pe))}
    return agg


def verdict(agg: dict, gates: dict | None = None) -> list[dict]:
    """Danh sách VI PHẠM, sắp theo mức vượt ngưỡng. Rỗng = đạt."""
    g = gates or GATES
    out = []

    def add(what, where, val, lim, worse_high=True):
        bad = val > lim if worse_high else val < lim
        if bad:
            out.append({"check": what, "where": where, "value": round(float(val), 3),
                        "gate": lim, "over": round(abs(val - lim) / max(abs(lim), 1e-6), 2)})

    for s, row in agg.items():
        if s.startswith("_"):
            continue
        if row.get("dead_on_all"):
            out.append({"check": "slider_dead", "where": s, "value": 0.0, "gate": ">0", "over": 1e9})
            continue
        for k, gk in (("hair_leak_pct", "hair_leak_pct"), ("bg_leak_pct", "bg_leak_pct"),
                      ("bg_peak_ipd", "bg_peak_ipd"),
                      ("skin_edge_err_p95", "skin_edge_err_p95"), ("iris_px", "iris_px"),
                      ("teeth_px", "teeth_px"), ("fold_pixels", "fold_pixels")):
            if f"{k}_med" in row:
                add(k, s, row[f"{k}_med"], NGOAI_LE_CO_TEN.get((k, s), g[gk]))
        if "amp_ipd_pct_med" in row:
            add("amp_too_weak", s, row["amp_ipd_pct_med"], g["amp_ipd_pct_min"], worse_high=False)
        # Head Pose: mống mắt/răng PHẢI đi theo khối đầu (xem `HEADPOSE`). Chỉ dòng của ba trường
        # đó mang hai khoá này; ngưỡng là `FOLLOW_MIN_PX`, KHÔNG lấy từ `gates` — nó không phải
        # mục tiêu chất lượng để ai đó chỉnh theo nguồn ảnh, nó là «có dịch hay không».
        for k in ("iris_follow_px", "teeth_follow_px"):
            if f"{k}_med" in row:
                add(k.replace("_px", "_missing"), s, row[f"{k}_med"], FOLLOW_MIN_PX,
                    worse_high=False)
    for k, v in agg.get("_symmetry", {}).items():
        # Cổng chấm DƯ LƯỢNG SOLVER (`.resid`: trường thô ÷ pose_gain ÷ lever_arm từng bên —
        # từ 02/08 đợt 6 có thêm mẫu số cánh tay đòn, xem `measure_slider`). `.max_px` sau
        # bảo vệ và `.sum_px` vẫn nằm trong bảng làm chẩn đoán nhưng KHÔNG làm gate: chúng đo
        # hình học vật che của từng tấm ảnh — mask bảo vệ CÓ NHIỆM VỤ cắt lệch bên khi tóc/đạo
        # cụ chỉ che một bên, và sum còn cõng thêm chiều dài cung vốn bất đối xứng tự nhiên
        # (DIEU-TRA-JAW-VSHAPE.md §6). File kết quả đo TRƯỚC 02/08 đợt 4 không có khoá `.resid`
        # → không có dòng đối xứng nào: đó là "chưa đo bằng thước mới", không phải "đạt".
        if k.endswith(".resid"):
            # CỠ MẪU TRƯỚC, NGƯỠNG SAU — xem `SYM_MIN_N`. `n` được `aggregate` ghi từ 02/08 đợt
            # 6; bảng đo cũ chưa có khoá đó nên lùi về `_n_frontal` (cận TRÊN của n, vì mỗi ảnh
            # chính diện góp nhiều nhất một giá trị cho mỗi khoá). Không có cả hai thì không
            # biết gì về cỡ mẫu ⇒ vẫn chấm, vì "không biết" không được phép trở thành "bỏ qua".
            n = v.get("n", agg.get("_n_frontal"))
            if n is not None and n < SYM_MIN_N:
                print(f"   [bỏ qua] {k}: n = {n} < {SYM_MIN_N} — n quá nhỏ, KHÔNG CHẤM "
                      f"(med {v['med']:.3f}, ngưỡng {g['symmetry_resid_pct']})")
                continue
            add("symmetry_resid", k, v["med"], g["symmetry_resid_pct"])
    if "_preview_export" in agg:
        add("preview_export", "stress", agg["_preview_export"]["p95"], g["preview_export_px"])
    return sorted(out, key=lambda r: -r["over"])


def verdict_by_source(result: dict) -> list[dict]:
    """
    `verdict` nhưng tách theo NHÓM NGUỒN ẢNH, mỗi nhóm chấm bằng ngưỡng của chính nó
    (`GATES` phủ bởi `GATE_BY_SOURCE`). Mỗi dòng mang thêm "group" để bảng in tự nói nó đo
    trên quần thể nào — một bảng gộp studio với FFHQ là bảng đem hai quần thể khác nhau chia
    chung một ngưỡng, và chính nó đã sinh ra loạt "vi phạm" đối xứng giả trên ảnh studio.

    ĐƯỜNG LUI cho file kết quả cũ: chưa có `aggregate_by_source` thì tự dựng lại từ danh sách
    per-image (khoá `images` — bản `-full`) nếu còn; bản slim cũ đã cắt per-image thì trả
    `verdict` gộp y như trước. Lệnh `gate` phải đọc được mọi file từng ghi ra — một cái cổng
    gãy trên quá khứ của chính nó là cái cổng sẽ bị bỏ qua.
    """
    by_src = result.get("aggregate_by_source")
    if not by_src:
        imgs = result.get("images") or result.get("results") or []
        srcs = sorted({im.get("source") for im in imgs if im.get("source")})
        by_src = {s: aggregate([im for im in imgs if im.get("source") == s]) for s in srcs}
    if not by_src:
        return verdict(result.get("aggregate", {}))
    out = []
    for src in sorted(by_src):
        for row in verdict(by_src[src], {**GATES, **GATE_BY_SOURCE.get(src, {})}):
            row["group"] = src
            out.append(row)
    return sorted(out, key=lambda r: -r["over"])


def main() -> int:
    """Tự kiểm: đo MỘT ảnh studio thật, in bảng đủ bảy phép đo."""
    import json
    # Đường TƯƠNG ĐỐI theo file này (§3.15 sổ việc, sửa 23/08/2026) — kho đã đổi tên,
    # đường tuyệt đối «App chỉnh ảnh» cũ trỏ vào chỗ không tồn tại. parents[3] = gốc kho.
    f = sorted((Path(__file__).resolve().parents[3] / "Demo" / "Ảnh Raw demo").glob("*.JPG"))
    if not f:
        print("không thấy ảnh demo")
        return 1
    t = tuning.EngineTuning()
    t0 = time.time()
    ctx = build_ctx(f[0].stem, core.imread(str(f[0])), t)
    print(f"ngữ cảnh {time.time() - t0:.1f}s  ipd={ctx.face.ipd:.1f} face_w={ctx.face_w_px:.1f}px")
    t0 = time.time()
    r = measure_image(ctx)
    print(f"đo {len(ALL_SLIDERS)} slider trong {time.time() - t0:.1f}s\n")
    def n(v, w=5, p=1):
        return (f"%{w}.{p}f" % v) if v is not None else " " * (w - 1) + "-"

    print(f"{'slider':20s} {'maxpx':>6s} {'%IPD':>5s} {'tóc%':>5s} {'nền%':>5s} "
          f"{'mặt%':>5s} {'nềnPk':>5s} {'biên%':>6s} {'iris':>5s} {'fold':>5s}")
    for s in ALL_SLIDERS:
        d = r["sliders"][s]
        print(f"{s:20s} {d['max_px']:6.2f} {d['amp_ipd_pct']:5.2f} {n(d['hair_leak_pct'])} "
              f"{n(d['bg_leak_pct'])} {n(d['face_leak_pct'])} {n(d['bg_peak_ipd'], 5, 2)} "
              f"{n(d.get('skin_edge_err_p95'), 6, 2)} "
              f"{d['iris_px']:5.2f} {d['fold_pixels']:5d}")
    print(f"\npreview↔export: max {r['preview_export_max_px']:.3f} px "
          f"(trung bình {r['preview_export_mean_px']:.3f})")
    print("chính diện:", r["frontal"])
    if r["symmetry_diff_pct"]:
        print("lệch L/R (%):", json.dumps({k: round(v, 1) for k, v in
                                           r["symmetry_diff_pct"].items() if "max_px" in k}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
