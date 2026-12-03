"""
Giảm nếp nhăn theo vùng giải phẫu — KHÔNG DÙNG BLUR.

=================================================================================================
VÌ SAO KHÔNG ĐƯỢC LÀM MỜ
=================================================================================================
Cách sai (và phổ biến): lấy mask vùng trán, blur nó, blend lại. Kết quả là một mảng da phẳng
lì cạnh một mảng da còn lỗ chân lông — mắt người bắt được ngay, kể cả người không biết retouch.
Nếp nhăn biến mất cùng với TOÀN BỘ kết cấu, mà kết cấu mới là thứ chứng minh đó là da thật.

Cách ở đây: nếp nhăn không phải "tần số cao chung chung", nó là một CẤU TRÚC CÓ HÌNH DẠNG —
đường TỐI, THUÔN DÀI, nằm ở dải tần TRUNG. Ba tính chất đó tách nó khỏi lỗ chân lông (tròn,
tần số cao) và khỏi bóng đổ (mảng rộng, tần số thấp). Nên:

    1. DÒ bằng Frangi vesselness — bộ lọc y khoa vốn để tìm mạch máu trong ảnh chụp mạch.
       Cùng dạng bài toán: "tìm cấu trúc dạng dải trên nền nhiễu". Nó phân tích ma trận Hessian
       ở nhiều tầng sigma và trả lời "chỗ này giống một cái dải đến mức nào", chứ không phải
       "chỗ này có tương phản đến mức nào" như mọi bộ dò cạnh.
    2. GIẢM biên độ CHỈ ở dải tần trung, CHỈ tại nơi bản đồ ridge sáng.
       Dải cao (lỗ chân lông) đi qua nguyên vẹn về mặt toán học — xem `reduce`.

=================================================================================================
DẤU CỦA TRỊ RIÊNG QUYẾT ĐỊNH SÁNG HAY TỐI
=================================================================================================
Ở đáy một rãnh tối, đạo hàm bậc hai theo phương CẮT NGANG rãnh là DƯƠNG (hàm cường độ có cực
tiểu). Nên chỉ giữ nơi l2 > 0. Bỏ bước này thì bộ lọc bắt luôn cả sợi tóc sáng, vệt highlight
trên sống mũi và mép môi trên — và làm tối chúng đi.
"""

from __future__ import annotations

import dataclasses
import hashlib
import logging
import os
import threading
import time

import cv2
import numpy as np

from . import masks, nhip_keo
from .core import dilate_ellipse, norm
from .landmarks import Face
from .tuning import EngineTuning

# -------------------------------------------------------------------------------------------
# Hằng số của module
#
# Bốn con số của dải/ridge chạy từ NÚM `tuning.py` (nối 01/08/2026): `wrinkle_sigma_min_px`,
# `wrinkle_band_lo`, `wrinkle_ridge_grow`, `wrinkle_ridge_feather` — mặc định sống ở đó, lý do
# ghi ngay chỗ `reduce` đọc chúng. `_SIGMA_MIN_PX` dưới đây chỉ còn là mặc định tham số của hai
# hàm Frangi gọi trực tiếp (bench/test), cùng số với núm.
# -------------------------------------------------------------------------------------------

#: Sàn cho sigma của Frangi, tính bằng PIXEL. Đây là ngoại lệ duy nhất của quy tắc "mọi bán
#: kính theo IPD", và nó là ngoại lệ BẮT BUỘC: sigma < 0.5px thì kernel Gaussian rời rạc suy
#: biến thành xung đơn vị và đạo hàm bậc hai biến thành toán tử Laplace trần — bắt nhiễu chứ
#: không bắt dải. Trên proxy IPD~95px, tầng nhỏ nhất (0.004) ra 0.38px và chạm sàn này.
_SIGMA_MIN_PX = 0.6

#: Biên DƯỚI (phía cao tần) của dải trung, theo tỉ lệ IPD — PHẢI trùng với định nghĩa
#: "texture" của thước đo corpus (`_texture_energy` dùng ảnh − G(0.008·IPD)).
#:
#: Bản cũ lấy biên này = min(wrinkle_scales)·IPD = 0.004·IPD, tức dải bị TRỪ chồm sang dải
#: 0.004..0.008 mà gate texture_keep bảo vệ: mọi thứ trong khoảng đó là "texture" với gate
#: nhưng là "mid" với reduce. Trên ảnh thưa nếp không sao (k gần 0 ngoài rãnh), nhưng trên
#: ảnh lowlight-da-sẫm closeup (ffhq_03807) mật độ ridge dày đặc làm k phủ >1/4 diện tích
#: vùng và phần chồng dải ăn thẳng vào điểm gate (đo: wrinkle-alone 0.9141, combined 0.9016
#: < 0.92). Nâng biên lên đúng 0.008·IPD tách hẳn hai dải: texture_keep chỉ TĂNG trên mọi
#: ảnh (03807 alone 0.9141→0.975; demo_train_1 0.9611→0.985 — đo bằng replica bit-perfect),
#: đổi lại thành phần nếp mảnh hơn 0.008 IPD được giữ nguyên — đúng chủ trương "lỗ chân
#: lông và sợi tơ đi qua nguyên vẹn" ở docstring `reduce`.
_BAND_HI_SIGMA_IPD = 0.008

#: Dải "bóng rãnh" cho phép NÂNG ĐÁY: từ σ_lo tới σ_lo × hệ số này. Phản hồi thật sau bản
#: chuẩn-hoá-vùng: "Wrinkle chưa khác biệt nhiều lắm" — đo phổ thì rãnh cười còn nguyên phần
#: bóng RỘNG hơn biên dải trung (σ_lo ≈ 11px): giảm 80% dải trung vẫn chừa lại cái bóng làm
#: mắt đọc ra nếp. Thành phần nâng-đáy lấy đúng dải σ_lo..K·σ_lo, CHỈ chiều dương (đáy tối
#: hơn lân cận — không hạ highlight), CHỈ trong mask ridge hẹp — đây là thao tác dodge rãnh
#: của retoucher, không phải blur vùng.
#:
#: 2.0 → 3.0 (W1d, 08/08/2026): rãnh SÂU của mặt già (marionette, nếp má) có bóng rộng hơn
#: 2σ_lo — đo vòng W1d trên Henry-Winkler: K=3 kéo att(zone Evoto) marionette_100 lên và
#: residual 3 rãnh sâu về sát mức Evoto mà texture_keep không suy suyển; K=4 không thêm gì
#: (đo: marionette 0.463 vs 0.464), gain 1.5× trên lift thì phá nose (residual rãnh 0.028
#: so với Evoto 0.86 — quá tay) và tụt texture_keep nasal 0.936 < ngưỡng. Giữ K=3.
_LIFT_SIGMA_K = 3.0

#: Cổng ĐỘ SÂU TỐI — tách nếp nhăn khỏi eyeliner/lông mi. Phản hồi thật: "làm giảm đi mất màu
#: đen ở eyeliner và lông mi" — với Frangi thì mi/liner là cấu trúc dạng-dải HOÀN HẢO và tối
#: mạnh nhất khuôn mặt, chuẩn hoá vùng còn khuếch đại nó lên. Nhưng hai thứ khác nhau ở ĐỘ SÂU:
#: nếp là rãnh NÔNG trên da (đo demo_train_27: depth p90 = 0.202 tại rãnh cười thật), mực và
#: mi là ĐEN ĐẬM (p90 = 0.382 vùng mắt). Gate mềm 0.22→0.34: dưới 0.22 giữ nguyên lực, trên
#: 0.34 lực về 0. Đây là THÊM một nhân chứng (độ sâu) chứ không phải nới ngưỡng dò.
#:
#: PHẠM VI CỔNG THU HẸP (07/08/2026): cổng chỉ còn áp trong crowsfeet + nose — nơi mực/mi và
#: bóng lỗ mũi thật sự tồn tại. Áp toàn hộp là chặn nhầm rãnh DA sâu của người già (rãnh thật
#: của Henry-Winkler tối hơn 0.34: perioral-zone 40% ridge px dưới nửa lực) — "nếp càng sâu
#: càng bị bỏ qua" chính là cổng này đặt sai chỗ, không phải sai ngưỡng. Xem `_lop_tan_so`.
_DEPTH_SIGMA_K = 0.06
_DEPTH_KEEP, _DEPTH_ZERO = 0.22, 0.34

#: HỆ SỐ GAMMA DÒ — nhân vào `t.wrinkle_gamma` CHỈ trong chuỗi ridge của module này
#: (W1d, 08/08/2026). Nếp mềm của mặt già (marionette, nếp má dưới) có ‖H‖ thấp: với gamma
#: 0.06 chúng chỉ đạt nửa thang saturate của Frangi và lực ra yếu — đo vòng W1d trên
#: Henry-Winkler: gamma dò 0.025 (≈0.06×0.42) nâng att(zone Evoto) marionette 0.436→0.490,
#: cheek 0.610→0.628, eye 0.456→0.483 mà texture_keep vẫn trong ngưỡng (nasal −0.025, các
#: vùng khác ≤ −0.016); 0.02 thì texture_keep nasal thủng (−0.031 > 0.03). VÌ SAO KHÔNG đổi
#: mặc định `wrinkle_gamma` trong tuning.py: `auto.py` dùng CHÍNH `t.wrinkle_gamma` cho
#: ridge_map đo mật độ nếp, và `auto_wrinkle_ref` đã hiệu chỉnh theo 0.06 — đổi mặc định là
#: phá thang automation; registry cũng cảnh báo dưới 0.015 theo thang cũ. Nhân hệ số cục bộ
#: thì núm vẫn sống (tỉ lệ thuận), automation giữ nguyên thang.
_DET_GAMMA_K = 0.42

#: ĐƯỜNG CONG LÕM trên soft0 ĐÃ chuẩn hoá vùng: soft0**0.5 (W1d, 08/08/2026). Đo trên dấu
#: chân Evoto: rãnh mềm giữa thang (soft 0.2–0.5 sau chuẩn hoá p95) là nơi Evoto ăn mạnh mà
#: bản tuyến tính bỏ đói — E-weighted k của zone marionette chỉ 0.401 dù resid 3 rãnh sâu đã
#: ngang Evoto. Mũ 0.5 kéo mid lên (0.36→0.6) mà giữ nguyên hai đầu 0/1; áp CHỈ khi đã
#: chuẩn hoá (ref ≥ 0.02) — áp lên soft thô chưa chia thang là khuếch đại nhiễu nền.
#: Đo mũ 0.6/0.5 cùng bộ: 0.5 thêm +0.02..+0.03 att các vùng thiếu, texture_keep còn ≥0.952
#: (ngưỡng: không tụt quá 0.03 so bảng trước — sát nhất là nasal 0.977→0.952).
_CONG_SOFT = 0.5

#: ĐƯỜNG CONG THANH TRƯỢT → LỰC: amount**0.62 (W1d, 08/08/2026). Cặp 50/100 của Evoto không
#: tuyến tính: att mức 50 bằng 39–73% mức 100 (trung vị ~55%), còn tuyến tính amount=0.5 chỉ
#: cho ~45%. Mũ 0.62 (0.5**0.62 ≈ 0.65) khớp cả 6 cặp 50/100 trong dung sai −0.15 của chiến
#: dịch (sát nhất: marionette_50 0.357 vs đích 0.361). Đơn điệu, giữ 0→0 và 100→1 nên thứ
#: tự mức luôn đúng. Áp trong `_weights` — vẫn NGOÀI cụm Q không-đọc-amount.
_CONG_AMOUNT = 0.62

# -------------------------------------------------------------------------------------------
# NHÁNH LaMa CHO RÃNH SÂU (W3, 08/08/2026) — thay khối treo «if False and LAMA_SAFE» cũ.
#
# Vì sao: đường tần-số đã kịch biên an toàn (SAU2) mà cheek_100/marionette_100 vẫn hụt Evoto
# ~0.05 — Evoto xoá rãnh sâu tới residual 0.30/0.77, mức «vẽ lại da», chỉ inpaint chạm được.
# Khuôn theo đường LaMa của blemish (mụn lớn): mask nhị phân ĐỘC LẬP slider → inpaint MỘT lần
# → memo theo ảnh+mask → slider chỉ blend. Mọi lỗi model (thiếu file/None/NaN/exception) →
# weight 0 toàn cục, đường tần-số nguyên vẹn.
#
# Ngưỡng chọn bằng ĐO trên Henry-Winkler (probe 08/08, ipd 203): 3 rãnh sâu nhất mỗi zone
# Evoto có soft0(sau chuẩn hoá vùng) ≥ 0.94 và depth 0.115–0.352, trong khi nền soft0>0.3
# có depth p50 chỉ 0.002–0.013 — hai ngưỡng dưới đây tách đúng LỚP RÃNH SÂU khỏi nếp thường.
# -------------------------------------------------------------------------------------------

#: Sàn soft0 (SAU chuẩn hoá vùng + mũ `_CONG_SOFT`) để một pixel được coi là «rãnh» đủ chắc
#: cho inpaint. 0.60: mọi rãnh sâu đo được đều ≥ 0.94, còn 0.60 giữ trọn thân rãnh quanh đỉnh.
_LAMA_SOFT_THR = 0.60

#: Sàn ĐỘ SÂU TỐI (cùng thước depth = G(0.06·IPD) − gray của cổng mi/liner): rãnh sâu thật
#: của mặt già 0.115–0.352, nếp thường và nền da p50 ≈ 0.01 — 0.10 là ranh giữa hai lớp.
_LAMA_DEPTH_THR = 0.10

#: Thành phần liên thông phải THUÔN DÀI ≥ chừng này (·IPD) mới là rãnh — đốm nhỏ LaMa vá
#: thiếu ngữ cảnh trả màu lạ (bài học chấm hồng của khối treo cũ, giữ nguyên tinh thần).
#: 0.12 → 0.10 (đo Henry): rãnh sâu NHẤT của zone cheek (dưới mắt, (475,684), depth 0.185)
#: có component 22px @ipd203 — trượt ngưỡng 0.12 (24px) đúng 2px và cả ô biến mất.
_LAMA_MIN_SPAN_K = 0.10

#: Cạnh ô inpaint tối đa (·IPD). Dự kiến ban đầu 0.35 (giữ model gần 1:1) nhưng ĐO 08/08
#: trên Henry bác bỏ: rãnh má dài ~0.6–0.75·IPD, ô 0.35 chỉ phủ KHÚC GIỮA rãnh — LaMa nhìn
#: thấy rãnh chạy tiếp ở hai đầu ngoài mask và VẼ NỐI nét (crop patch_cheek_100_c1: vệt tối
#: hiện lại rõ hơn cả đường tần-số; ridge trong ô: gốc 146.5 → tần-số 20.6 → LaMa-ô-ngắn
#: 39.9). Mask inpaint một đường phải phủ TRỌN đường trong tầm ngữ cảnh — 0.85·IPD ôm được
#: rãnh dài nhất đo được; hộp cắt của inpaint_region thành ~2.6·IPD ≈ 530px @ipd203, model
#: 512 vẫn ~1:1. Trần CHI PHÍ thật không đổi: ≤ `_LAMA_MAX_CELLS` lượt model + trần diện tích.
_LAMA_CELL_K = 0.85

#: Ngưỡng YẾU (hysteresis) nối dài mask trong một ô: sau khi có hạt giống mạnh
#: (`_LAMA_SOFT_THR`/`_LAMA_DEPTH_THR`), phần ĐUÔI NÔNG của cùng rãnh chỉ cần đạt cặp này
#: và LIỀN KHỐI với hạt giống là vào mask. Không có nó, mask đứt khúc tại chỗ rãnh nông đi —
#: mỗi khe hở là một mồi cho model vẽ lại nét (cùng cơ chế với bài học ô-ngắn ở trên).
_LAMA_SOFT_WEAK = 0.40
_LAMA_DEPTH_WEAK = 0.06

#: Tối đa SỐ Ô mỗi lượt dựng lớp Q — trần chi phí: mỗi ô ~2.1s CPU lần đầu (số đo
#: inpaint_lama.TYPICAL_MS). Quá trần: ưu tiên đỉnh soft0·depth sâu nhất (chọn tham lam),
#: phần còn lại đi đường tần-số như cũ.
_LAMA_MAX_CELLS = 4

#: Trần TỔNG diện tích mask inpaint (·IPD²), đếm SAU khi nở `_LAMA_GROW_K`. Vượt là mask
#: đã bắt nhầm mảng (râu/bóng), thà bỏ còn hơn vá tràn. 0.12 → 0.18 (đo Henry): một ô
#: component-trọn-rãnh sau hysteresis ≈ 1.3–2.4k px, ba ô đầu của cheek đã 4.9k ≈ 0.12·IPD²
#: — ô thứ tư HỢP LỆ (rãnh má giữa, span 66px) bị trần cũ chặn im lặng. 0.18 ≈ 4 ô đầy.
_LAMA_AREA_K = 0.18

#: Bán kính NỞ mask ô trước khi đưa vào model (·IPD). Đo 08/08 trên Henry: mask chỉ là lõi
#: tối (soft∧depth) mảnh 2–4px thì LaMa «vẽ nốt» chính đường tối đó từ ngữ cảnh hai đầu —
#: att zone TỤT (cheek −0.091, smile −0.287) thay vì tăng. Nở phủ trọn bề ngang rãnh + vai
#: sáng hai bên thì model không còn mẫu-đường để nối và trả về DA — đúng mẹo «mask phải rộng
#: hơn sợi dây» của mọi pipeline wire-removal.
_LAMA_GROW_K = 0.025

#: NGHIỆM THU Ô bằng CHÍNH thước Frangi, chuẩn so sánh là ĐƯỜNG TẦN-SỐ MÔ PHỎNG MỨC 100
#: (sim = base − mid0·k + lift0·k với k = soft0·max_reduce — tất định trong cụm Q, không
#: đọc amount): Σridge trên vành mask-nở-7px của ô sau vá phải ≤ hệ số này × Σridge của
#: sim. Vì sao chuẩn là tần-số chứ không phải ảnh gốc: đo Henry 08/08, ô hàm-râu (768,436)
#: giảm ridge còn 0.29 so GỐC — nghe hay, nhưng đường tần-số ở đúng chỗ đó còn 0.15–0.2,
#: dán ô là att zone TỤT (một seam 87px tại (726,415) Σ+11.4). LaMa chỉ được thay tần-số
#: khi THẮNG tần-số; vì sao là ridge chứ không proxy dải-trung: proxy mù với NÉT mảnh và
#: cho ô seam đậu oan (0.62). 0.95 = phải thắng thật sự, có lề nhiễu.
_LAMA_ACCEPT = 0.95

#: Vế OR TUYỆT ĐỐI của nghiệm thu: ô được nhận nếu chỉ thêm ≤ chừng này đơn vị Σridge trên
#: vành so với sim tần-số. Vì sao cần: Frangi PHI TUYẾN — sim đè biên độ dải-trung xuống
#: dưới gối gamma nên Σridge(sim) ≈ 0 và TỈ SỐ nổ với mọi ô, kể cả ô chỉ thêm ~1–2 đơn vị
#: nhưng xoá HẲN biên độ rãnh (thước residual — tần-số chỉ «làm nhạt» được tới 0.5–0.8,
#: Evoto xoá tới 0.30). ĐÃ THỬ 8.0 và LOẠI: các ô rìa (+6.1..+9.6) DAO ĐỘNG quanh ngưỡng
#: giữa hai ngữ cảnh gọi (reduce thẳng vs qua pipeline — stage input lệch vài bit là điểm
#: đo lệch theo), đậu ở đường này rớt ở đường kia, và ô marionette đậu qua pipeline còn làm
#: residual groove2 XẤU đi (0.565→0.758). 4.0 nằm xa mọi ô rìa: ô sạch thật (−4.8..+3.4)
#: đậu ở CẢ hai ngữ cảnh, ô nhiễu/seam (+6.1 trở lên) rớt ở cả hai — hành vi tất định.
_LAMA_ACCEPT_ABS = 4.0

#: Mức THANH (thang `norm` 0..1) mà đuôi LaMa bắt đầu ăn — gốc của `_LAMA_K0` ngay dưới VÀ của cổng
#: `lama_co_tac_dung`. Một con số, hai người đọc: đổi nó thì đuôi và cổng đi cùng nhau.
_LAMA_A0 = 0.5

#: Điểm bắt đầu ăn LaMa trên thang wsub (= amount^`_CONG_AMOUNT` trong lõi vùng):
#: 0.5**0.62 ≈ 0.651 tức THANH 50. Mức ≤50 thuần tần-số (an toàn, giữ hành vi SAU2 đã đạt
#: ở mọi state 50); từ 50→100 smoothstep tăng dần, đầy ở 100 — đúng chỗ Evoto «vẽ lại da».
_LAMA_K0 = _LAMA_A0 ** _CONG_AMOUNT

#: Các thanh BỊ CẤM đường LaMa (phán quyết LAMA_SAFE 30/07: mask quanh mắt bắt liner/mi/bóng mí,
#: da LaMa đè lên thành mảng kem). Ba người đọc cùng một danh sách: `_lama_mask` (tập vùng được
#: gieo ô), đuôi `reduce` (tử số ramp bỏ các thanh này) và cổng `lama_co_tac_dung`.
_LAMA_CAM_THANH = ("eye_wrinkles",)

#: Lề tương đối của cổng `lama_co_tac_dung` — nuốt sai số làm tròn float32 của tỉ số ramp (xem đó).
_LAMA_CONG_LE = 1e-6

#: CHỈ CHO TEST/ĐO (monkeypatch). `True` (mặc định) = cổng `lama_co_tac_dung` có hiệu lực; `False` = dựng
#: lớp LaMa như trước 19/09 bất kể thanh — đường so của `test_lama_nep_theo_thanh.py` và thước A/B. Không
#: đọc biến môi trường nào: đây không phải một cửa người dùng vặn được.
_CONG_LAMA_THEO_THANH = True


def lama_co_tac_dung(p) -> bool:
    """Lớp LaMa của cụm Q CÓ THỂ đổi một pixel nào của lượt này không — cổng TRƯỚC khi dựng nó (19/09).

    VÌ SAO (phản biện lane CORE, 19/09): lớp LaMa (ô LaMa + vá dải) được dựng KHÔNG đọc amount — đúng hợp
    đồng cụm Q — rồi đuôi `reduce` mới nhân nó với `r = smoothstep((ratio − K0)/(1 − K0))`. Mọi thanh ≤ 50
    cho `r ≡ 0`, tức lớp ấy nhân 0 ở MỌI pixel: một đến bốn lượt suy luận 512² (~1 s mỗi lượt) mua một
    kết quả bị vứt từng bit. Mà cả năm chip Nhóm chủ thể của app đều ≤ 50 (Nữ 20/25/25, Cao tuổi nữ ≤ 40).
    Tệ hơn: ô LaMa băm NỘI DUNG mảnh cắt SAU màu, nên mỗi cú CHỐT màu đổi khoá và trả lại trọn số lượt ấy
    — khung chốt về `lamaPending`, app chờ thêm 2–4 s cho một lớp không đóng góp gì (đo của người phản
    biện: 18/18 cú chốt treo trên 6/7 ảnh với preset nữ; bản 2 hết treo chỉ khi thanh nếp = 0).

    CHẶN TRÊN CỦA TỈ SỐ RAMP — vì sao cổng này ĐÚNG TỪNG BIT chứ không phải xấp xỉ: tử số ramp là
    `_weights(…, bo_qua=_LAMA_CAM_THANH)` = max theo thanh f của (mask_f · a_f) kẹp `editable` (≤ 1),
    với a_f = norm(v_f)^γ; mẫu số `lama_wl` = max(max theo CÙNG tập thanh của `_region_source`, 0,2),
    và `_region_source` ≥ đúng mask mà tử số dùng (`_vung_no`, hợp thêm `body_region` ở vùng ngoài mặt).
    Nên ratio ≤ A := max_f a_f ở MỌI pixel. A ≤ K0 ⇒ r = 0 ⇒ `lam` = 0 ⇒ `res0·1 + patch·0` = res0 —
    chính là nhánh `lama_patch is None`. Làm tròn float32 của tỉ số (≤ 4 lần làm tròn, ≤ 2,4e-7 tương
    đối) có thể đẩy ratio nhích quá K0 đúng ở thanh 50 — nên cổng chỉ ĐÓNG khi A ≤ K0·(1 − 1e-6): thanh
    50 vẫn dựng lớp LaMa y như cũ (và `test_wrinkle_box` ca 10 vẫn đo đúng hợp đồng «50 trùng bit» trên
    lớp THẬT), thanh ≤ 49,9999 thì không.

    Tập thanh = mọi thanh của `SLIDER_REGIONS` TRỪ `_LAMA_CAM_THANH` — đúng tập mà `_lama_mask` gieo ô và
    tử số ramp đọc. Thanh mắt 100 một mình không mở cổng: nó bị cấm LaMa, ramp đã bỏ nó ra.

    CHỈ ĐÚNG VỚI RAMP ĐÚNG CHỖ: chứng minh trên cần tử số và mẫu số ramp cùng hệ toạ độ. Đuôi bản 1.9 đọc
    tử số LỆCH HỘP khi thanh mắt > 0 (khối «RAMP LaMa LỆCH HỘP» trong `reduce`) và ở đó lớp LaMa CÓ rò
    pixel ở thanh ≤ 50 — nên `reduce` chỉ hỏi cổng này khi `lama_dung_cho` (công thức bản ≥ 2).

    Khoá memo cụm Q (`_lop_key`) mang giá trị `lama` SAU cổng, nên kéo một thanh vượt 50 là trượt ô đúng
    MỘT lần và dựng lớp LaMa; kéo trong cùng một phía của 50 thì ô vẫn trúng như cũ.
    """
    if not _CONG_LAMA_THEO_THANH:
        return True
    tran = _LAMA_K0 * (1.0 - _LAMA_CONG_LE)
    for fld in SLIDER_REGIONS:
        if fld in _LAMA_CAM_THANH:
            continue
        # CÙNG biểu thức với `_weights` — hai chỗ tính a_f phải là một phép.
        if norm(float(getattr(p, fld, 0.0))) ** _CONG_AMOUNT > tran:
            return True
    return False

# -------------------------------------------------------------------------------------------
# VÁ DẢI-GIỚI-HẠN CHO RÃNH SÂU MÀ LaMa KHÔNG NHẬN (RT-01, 18/09/2026)
#
# Vì sao: sau SAU4 còn đúng hai state hụt đích Evoto−0,15 trên Henry-Winkler — cheek_100
# (+0,630 / đích 0,647) và marionette_100 (+0,496 / đích 0,546). Mổ 18/09 (dấu chân Evoto,
# pipeline thật): 48,8 % năng lượng ridge CÒN LẠI của cheek nằm ngay trong mask rãnh
# hysteresis (2 437 px) — chính các component mà LaMa RỚT nghiệm thu (nó VẼ LẠI nếp trên nền
# râu/cổ áo, +9,1..+49,3 Σridge) hoặc bị guard môi/ngưỡng cắt vụn dưới `_LAMA_MIN_SPAN_K`
# (marionette: mọi mảnh trong zone chỉ 1–33 px). Vặn LaMa lên hay nới guard đều đã bị đo bác
# (xem `_LAMA_ACCEPT_ABS`). Đường tần-số thì kịch trần: k ≤ 0,95 chỉ đè DẢI TRUNG, còn cái
# BÓNG dải thấp của rãnh (σ > σ_lo) vẫn nguyên — residual 3 rãnh dừng ở 0,5–0,8.
#
# Cách làm — vẫn là tách-thang, KHÔNG blur, KHÔNG model: trong mask rãnh (nở vừa đủ phủ bề
# ngang rãnh) thay phần low+mid = G(σ_hi) của KHUNG TẦN-SỐ mô phỏng mức 100 (`sim`) bằng
# KHUẾCH TÁN từ hai vai rãnh (push-pull `_lap_day` — tất định, không tham số theo pixel),
# rồi cộng lại NGUYÊN dải cao (< 0,008·IPD: lỗ chân lông, sợi tơ) của chính `sim`. Không có
# gì để «vẽ lại nếp»: nội dung mới chỉ là nội suy mượt của da hai bên. Đi chung đuôi amount
# với LaMa (`_LAMA_K0`): thanh ≤ 50 r = 0 ⇒ TRÙNG BIT đường tần-số cũ; ô LaMa ĐẬU giữ nguyên
# patch LaMa — vá dải chỉ nhận phần LaMa bỏ lại. KHÔNG đứng sau cổng «máy có model»: nhánh
# này không gọi model lượt nào, xem `_lama_mask`.
#
# SỐ NGHIỆM THU (18–19/09, Henry-Winkler qua pipeline.apply; «att zone» = phần ridge bị xoá
# trong dấu chân Evoto của thanh, đích = Evoto − 0,15):
#
#   cheek_100 +0,736 (đích 0,647) · marionette_100 +0,5537 (đích 0,546; nhờ TẦNG HAI phân đoạn —
#   khối `_VA_DEPTH_SEED`) · smile_100 +0,849 (đích 0,816) · nasal_100 +0,705 · perioral_100
#   +0,211 · forehead_100 +0,696. texture_keep zone tụt xấu nhất −0,0241 so với bản trước khi có
#   vá dải (trần −0,03). Mọi state 50 và slider 0: TRÙNG BIT đường tần-số.
#
# Guard môi 0,04·IPD và cổng kề mảng đen GIỮ NGUYÊN: nới chúng là hai thứ đã đo và bác trên
# Henry-Winkler — ô hàm-cằm trên nền râu/cổ áo thì LaMa VẼ LẠI nếp (+9,6…+24,4 ridge).
# Gate hồi quy: engine/tests/test_wrinkle_box.py ca 6–11.
#
# Gate corpus 24 ảnh (`tests/test_retouch_foundation.py --only corpus`) VẪN ĐỎ ở tám hàng dưới
# 0,92 (ffhq 10544 · 02050 · 17280 · 16401 · 05565 · 06443 · 01757 · 11715; thấp nhất 10544
# ≈ 0,869) — đỏ Y HỆT khi chưa có nhánh này (đo bằng chính `_evaluate` của gate trên cả hai bản);
# nhánh này dịch xa nhất −0,0016. Assert của gate dừng ở hàng đỏ ĐẦU TIÊN, nên «một ca
# texture_keep» trong sổ nợ chỉ là hàng đầu trong tám — không phải cả món nợ.
# -------------------------------------------------------------------------------------------

#: Nở mask rãnh trước khi lấp (·IPD). Mask hysteresis chỉ là LÕI TỐI 2–8 px; biên lấp phải
#: đứng trên VAI rãnh thì khuếch tán mới mang màu da chứ không mang màu sườn tối vào. 0,015
#: (3 px @ipd 203) phủ hết sườn của mọi rãnh đo được; LaMa cần 0,025 vì lý do khác (model
#: nối nét) — ở đây không có model nên nở rộng hơn chỉ là phẳng thêm da vô cớ.
_VA_GROW_K = 0.015

#: Feather trọng số vá (·IPD, sàn 1 px) — mềm đủ để bước low-band không thành cạnh.
#: CẢNH BÁO đã trả giá một lần: ngoài mask patch trùng `sim` = khung tần-số MỨC 100, KHÔNG
#: phải `res0` của thanh đang kéo — nên feather thò ra ngoài là kéo pixel đó lên mức 100.
#: Vì thế trọng số bị kẹp lại bằng `clamp` ngay sau khi mềm hoá (xem `_va_dai`).
_VA_FEATHER_K = 0.008

#: CỔNG BỀ DÀY component (2 × bán kính nội tiếp lớn nhất, ·IPD): nếp là NÉT mảnh, mảng tối
#: dày là bóng tiếp xúc/rãnh giải phẫu — lấp chúng là xoá khối chứ không phải xoá nếp. Đo
#: 18/09: mọi rãnh thật của Henry ≤ 0,042 (cheek/marionette/nasal, 65 component); rãnh CÁNH
#: MŨI của ffhq_01172 0,059 (lấp là mất ranh cánh mũi — crop x3_antoan_01172), bóng tiếp xúc
#: môi-thái dương của ffhq_05565 0,075 (lấp ra mảng sáng cạnh cứng — crop x3_antoan_05565).
#: Rớt cổng = component đó đi đường tần-số như hôm qua, không phải mất gì.
_VA_DAY_K = 0.045

#: CỔNG «KỀ MẢNG ĐEN»: depth (cùng thước G(0,06·IPD) − gray) lớn nhất trong vành 2×nở quanh
#: component. Mảnh rãnh sát LỖ MŨI/khoang miệng/mực thì biên lấp dẫm lên sườn đen và kéo lệch
#: mép bộ phận (đo ffhq_05565: mảnh 2 px cạnh lỗ mũi, vành 0,353 → Δ 33/255 ngay viền lỗ
#: mũi). Rãnh da thật sâu nhất đo được: vành 0,251 (Henry nasal c2); mảnh sát lỗ mũi 0,324
#: và 0,353. 0,30 nằm giữa; cùng họ với `_DEPTH_KEEP/_DEPTH_ZERO` (mực ≥ 0,34).
_VA_DEPTH_VANH = 0.30

#: Cạnh dài hộp bao tối thiểu của một mảnh (·IPD, sàn 3 px): hạt 1–3 px là nhiễu ngưỡng chứ
#: không phải mảnh rãnh — các mảnh thật bị guard cắt vụn của marionette dài 5–14 px @ipd 203.
_VA_MIN_SPAN_K = 0.02

# -------------------------------------------------------------------------------------------
# TẦNG HAI CỦA PHÂN ĐOẠN VÁ DẢI — đảo rãnh ĐỘ SÂU VỪA
#
# Vì sao: với riêng tầng một, `marionette_100` dừng ở 0,5272 (đích 0,546). Mổ trên Henry qua
# pipeline.apply: trong dấu chân Evoto của marionette, phần ridge CÒN LẠI là 24,8 đơn vị
# (trước 52,4). Mảnh component bị các cổng
# (dày/dài/kề mảng đen) chặn chỉ giữ 0,1 đơn vị — các cổng gần như không cắn trong zone. Dải
# `clamp` = 0 (guard môi + màng vùng wl ≤ 0,5) giữ 8,0 — vùng CẤM, lượt này không đụng. Phần
# lớn nhất, 10,0 đơn vị (att cục bộ chỉ 0,42 — đường tần-số một mình), nằm ở pixel NGOÀI mọi
# component hysteresis, TRONG vùng cho phép: các MẢNH RÃNH ĐỘ SÂU VỪA dọc hai nếp marionette
# và sát khoé miệng. 27/28 đảo như thế có depth max < 0,10 (đa số 0,06–0,09) — không pixel nào
# vừa soft0 ≥ 0,60 vừa depth ≥ 0,10, nên không bao giờ thành hạt giống LaMa.
#
# Ngưỡng 0,10/0,06 là của LaMa — MODEL vá thì phải chắc là rãnh sâu (bài học chấm hồng, vẽ lại
# nếp). Vá dải không có model: không vẽ được gì, dải cao đi nguyên, và bốn cổng theo component
# (dày, dài, kề mảng đen, `clamp`) vẫn gác từng mảnh. Nên nó được một tầng riêng: hạt giống ở
# CHÍNH ngưỡng YẾU của LaMa (0,06), nối đuôi tới 0,03. Cả hai vẫn cao gấp 2,3–5 lần nền da
# (depth p50 của nền soft0>0,3 chỉ 0,002–0,013 — số đo ở khối `_LAMA_*`), soft0 giữ nguyên hai
# ngưỡng 0,60/0,40 của LaMa.
#
# LUẬT CẤU TRÚC — tầng hai CHỈ THÊM ĐẢO, không nới component cũ: component nào của tầng hai
# chạm một component tầng một thì bỏ CẢ component đó. Đã ĐO lối ngược lại (cùng thước):
# nới luôn hysteresis của component cũ (0,06/0,03 cho cả mask) làm rãnh cũ DÍNH vào mảng nông
# quanh nó, component to ra, rớt cổng dày ⇒ mất cả phần vá cũ: `nasal_100` −0,045, `cheek_100`
# −0,031. Nối đuôi mà giữ component cũ riêng (trừ vành 2 px) thì `nasal_100` texture_keep zone
# tụt −0,028 (trần −0,03) — BÁC. Chỉ-thêm-đảo: không state nào tụt att (số ở khối nghiệm thu
# trên). Phần ridge TĂNG (vết mới) trong zone marionette gần như không đổi (1,32 → 1,37) trong
# khi phần giảm −28,93 → −30,36 — rãnh được lấp thật, không phải thước bị lừa. Tầm với tách bạch
# ở test_wrinkle_box ca 12 (rãnh tổng hợp depth max 0,093, dưới hạt LaMa, máy không model).
# Ở mức 45 tầng hai không chạm pixel nào (r = 0). Bộ an toàn râu/ria/kính: xem `_dao_tang_hai`.
#
# PHỤ THUỘC CỨNG — tầng hai KHÔNG tách được khỏi việc tử số ramp ở `reduce` lát CÙNG KHUNG HỘP
# với mẫu số (hai nhánh lát hộp ở MỘT chỗ). «≤ 50 trùng bit» không phải tính chất riêng của tầng
# hai: đảo của nó vô hại ở mức ≤ 50 CHỈ vì đuôi blend nhân r = 0, và r chỉ bằng 0 khi tử số cùng
# khung hộp với mẫu số. Đo 24 hàng corpus (preset combined, mọi thanh 45, thanh mắt bật, memo
# tắt): lát đúng khung ⇒ thủng ≤ 50: 0/24; giữ tầng hai mà lát lệch khung ⇒ thủng 24/24 và đảo
# tầng hai dán ở 45: 22/24 (nặng nhất ffhq_01757 17,5/255, 232 px).
# State Henry MỘT thanh không bắt được (thanh mắt = 0 ⇒ tử số là `wsub`, luôn đúng khung); ca
# 12 (mức 50 một thanh) và ca 14 (rãnh sâu, không đảo) cũng không. Khoá: test_wrinkle_box ca 15.
# -------------------------------------------------------------------------------------------

#: Hạt giống tầng hai: depth ≥ chừng này (∧ soft0 ≥ `_LAMA_SOFT_THR`). = `_LAMA_DEPTH_WEAK`.
_VA_DEPTH_SEED = 0.06

#: Đuôi hysteresis tầng hai: depth ≥ chừng này (∧ soft0 ≥ `_LAMA_SOFT_WEAK`), liền khối với hạt
#: giống qua cầu 3 px — cùng cầu với tầng LaMa.
_VA_DEPTH_WEAK = 0.03

#: Hộp làm việc trong KHÔNG GIAN MẶT CHUẨN: (u_min, u_max, v_min, v_max), đơn vị IPD.
#: Bao trọn mọi vùng trong `masks.REGION_NAMES` mà file này dùng tới, cộng lề. Cố ý KHÔNG suy ra
#: từ mask vùng: hộp phải độc lập với giá trị slider thì bản đồ ridge mới cache được — xem
#: `_ridge_cached`. Vùng rộng nhất là `crowsfeet` (|u| tới 1.16) và `neck`: từ khi neck đo
#: theo giải phẫu thật (`spec_for`: tâm `oval_bottom + 0.55`, bán kính 0.55, smoothstep của
#: `_ellipse` còn đuôi tới 1.2275×bán kính) thì đáy mask chạm `oval_bottom + 1.225` ≈ v 3.33
#: với cằm thấp nhất đo được (oval_bottom ≈ 2.1). Biên cũ 2.75 CẮT CỤT đáy cổ: đo được delta
#: dừng đúng tại v = 2.75 (0.97 IPD dưới cằm) trong khi mask nguồn phủ tới 1.12 IPD — hộp,
#: không phải mask, là chỗ nghẽn. 3.45 = 3.33 + lề 0.12.
_WORK_BOX = (-1.35, 1.35, -1.05, 3.45)


# -------------------------------------------------------------------------------------------
# Ánh xạ slider → vùng giải phẫu
# -------------------------------------------------------------------------------------------
#
# Đây là toàn bộ phần "10 slider" của bảng Wrinkles. Chúng KHÔNG phải 10 thuật toán — chỉ là
# một phép giảm ridge duy nhất áp lên các vùng khác nhau. Thêm slider mới = thêm một dòng.
#
# `smile_line` có L/R RIÊNG: mặt người không đối xứng, và ảnh chụp góc 3/4 thì rãnh cười bên
# quay ra xa bị phối cảnh nén lại — một slider áp đều hai bên là chỉnh vừa bên này, quá tay
# bên kia.

SLIDER_REGIONS: dict[str, tuple[str, ...]] = {
    "forehead":     ("forehead",),
    "eleven_lines": ("glabella",),
    "eye_wrinkles": ("crowsfeet_l", "crowsfeet_r"),
    "nasal":        ("nose",),
    "smile_line_l": ("nasolabial_l",),
    "smile_line_r": ("nasolabial_r",),
    "cheek":        ("cheek_l", "cheek_r"),
    "marionette":   ("marionette_l", "marionette_r"),
    "perioral":     ("perioral",),
    "neck":         ("neck",),
}


# -------------------------------------------------------------------------------------------
# Đạo hàm Gaussian
# -------------------------------------------------------------------------------------------


def _gauss_kernels(sigma: float,
                   sigma_min: float = _SIGMA_MIN_PX) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Ba nhân 1D: g, g', g''. Dựng giải tích chứ không xấp xỉ bằng Sobel.

    Sobel là đạo hàm của một nhân cố định 3x3 — nó KHÔNG có tham số sigma, nên không thể dùng
    cho phân tích đa tầng. Frangi cần đúng sigma đã chọn ở mỗi tầng, và cần chuẩn hoá theo
    sigma² để đáp ứng giữa các tầng so sánh được với nhau.
    """
    s = float(max(sigma, sigma_min))
    r = int(max(1, round(3.0 * s)))
    x = np.arange(-r, r + 1, dtype=np.float32)
    g = np.exp(-(x * x) / (2.0 * s * s))
    g /= g.sum()
    g1 = (-x / (s * s)) * g
    g2 = ((x * x - s * s) / (s ** 4)) * g
    return g.astype(np.float32), g1.astype(np.float32), g2.astype(np.float32)


def _hessian(gray: np.ndarray, sigma: float,
             sigma_min: float = _SIGMA_MIN_PX) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Ixx, Ixy, Iyy đã chuẩn hoá theo sigma² (gamma-normalisation, gamma = 1).

    `sigma_min` NHẬN TỪ NGOÀI chứ không đọc thẳng hằng số module (01/08/2026). Núm
    `wrinkle_sigma_min_px` có dải 0.4–2.0 và hằng số cũ là 0.6: nếu hai hàm sâu này giữ sàn
    cứng 0.6 thì nửa dưới của thang (0.4–0.6) bị nống lên và người dùng kéo không thấy gì đổi.
    Đó đúng là cái bẫy vừa gặp ở `fs_texture_min_px` — nối núm mà chừa lại một sàn cứng bên
    dưới thì núm vẫn câm ở một phần dải. Mặc định của tham số giữ nguyên hằng số cũ nên chỗ
    gọi nào không truyền vẫn chạy y như trước.
    """
    g, g1, g2 = _gauss_kernels(sigma, sigma_min)
    s2 = np.float32(max(sigma, sigma_min) ** 2)
    B = cv2.BORDER_REPLICATE
    ixx = cv2.sepFilter2D(gray, cv2.CV_32F, g2, g, borderType=B) * s2
    iyy = cv2.sepFilter2D(gray, cv2.CV_32F, g, g2, borderType=B) * s2
    ixy = cv2.sepFilter2D(gray, cv2.CV_32F, g1, g1, borderType=B) * s2
    return ixx, ixy, iyy


# -------------------------------------------------------------------------------------------
# Frangi vesselness
# -------------------------------------------------------------------------------------------


def ridge_map(gray: np.ndarray, ipd: float, t: EngineTuning) -> np.ndarray:
    """
    Bản đồ "độ giống một đường tối thuôn dài", 0..1.

    Với mỗi tầng sigma trong `t.wrinkle_scales` (tỉ lệ theo IPD):

        Hessian → hai trị riêng l1, l2 với |l1| <= |l2|
        Rb = l1 / l2              độ "dải" — bằng 0 ở dải hoàn hảo, bằng 1 ở đốm tròn
        S  = sqrt(l1² + l2²)      độ tương phản của cấu trúc (chuẩn Frobenius của Hessian)
        V  = exp(-Rb²/2β²) · (1 - exp(-S²/2γ²))

    Số hạng đầu LOẠI ĐỐM TRÒN — đây chính là chỗ Frangi khác mọi bộ dò cạnh, và là lý do lỗ
    chân lông (tròn, Rb≈1) không lọt vào dù nó tối và sắc nét. Số hạng sau loại vùng phẳng:
    ở nơi không có cấu trúc, S≈0 nên V≈0, tức là nhiễu nền không bị khuếch đại.

    Chỉ giữ nơi l2 > 0 → chỉ cấu trúc TỐI trên nền sáng.

    `gray` là float32 2D thang 0..1. Trả về mảng mới cùng shape.
    """
    g = gray if gray.ndim == 2 else cv2.cvtColor(gray, cv2.COLOR_BGR2GRAY)
    g = np.ascontiguousarray(g, dtype=np.float32)

    beta2 = 2.0 * float(t.wrinkle_beta) ** 2
    out = np.zeros(g.shape, np.float32)

    # Sàn sigma ĐỌC TỪ NÚM. Xem `_hessian` về việc vì sao phải truyền xuống tận trong chứ
    # không chỉ kẹp ở đây.
    sigma_min = float(t.wrinkle_sigma_min_px)
    for k in t.wrinkle_scales:
        sigma = max(float(ipd) * float(k), sigma_min)
        ixx, ixy, iyy = _hessian(g, sigma, sigma_min)

        # Trị riêng dạng đóng của ma trận đối xứng 2x2 — nhanh hơn np.linalg.eigvalsh
        # khoảng 40 lần vì không phải dựng mảng (H·W, 2, 2).
        tr = ixx + iyy
        d = np.sqrt(np.square(ixx - iyy) + 4.0 * np.square(ixy))
        la = 0.5 * (tr + d)
        lb = 0.5 * (tr - d)

        swap = np.abs(la) > np.abs(lb)
        l1 = np.where(swap, lb, la)      # |l1| <= |l2|
        l2 = np.where(swap, la, lb)

        rb2 = np.square(l1 / np.where(np.abs(l2) < 1e-12, 1e-12, l2))
        s2 = np.square(l1) + np.square(l2)

        gamma2 = 2.0 * float(t.wrinkle_gamma) ** 2
        v = np.exp(-rb2 / beta2) * (1.0 - np.exp(-s2 / gamma2))
        v[l2 <= 0] = 0.0                 # chỉ giữ rãnh TỐI
        np.maximum(out, v, out=out)      # max qua các tầng

    return np.clip(out, 0.0, 1.0)


# -------------------------------------------------------------------------------------------
# Giảm nếp nhăn
# -------------------------------------------------------------------------------------------


#: SÀN σ/k của đường kim-tự-tháp (xem `_gblur`). Chọn 16 chứ không phải 8: ở σ/k = 8 sai lệch
#: lõi tăng gấp đôi (0,033 → 0,016 /255 trên bàn cờ cạnh cứng) mà KHÔNG nhanh hơn — thu nhỏ
#: mạnh hơn thì phần blur đã rẻ tới mức chi phí chuyển thành `cv2.resize`. Đo 23/08: σ=225,28
#: trên (5582×5074×3) — k=14 (σ/k=16) 76,8 ms vs k=28 (σ/k=8) 115,1 ms.
_THAP_SAN_SIGMA = 16.0

#: Dưới ngưỡng này `_gblur` đi thẳng cv2. σ=32 là chỗ k mới đạt 2 với sàn 16; dưới đó xấp xỉ
#: không có gì để mua (cv2 σ<32 đã ≤120 ms ở khổ xuất) mà vẫn phải trả một cặp resize.
_THAP_NGUONG_SIGMA = 32.0

#: Công tắc tắt đường kim-tự-tháp — `RETOUCH_NO_BLUR_THAP=1`. Cùng khuôn với
#: `RETOUCH_NO_COLOR_MEMO`: mọi con số «nhanh hơn bao nhiêu / lệch bao nhiêu» phải là hai lượt
#: chạy CÙNG một mã, khác đúng một biến môi trường. Đọc mỗi lần gọi để bật/tắt được giữa hai
#: khung (cùng kỷ luật với `reshape.gpu_yeu_cau`).
def _thap_tat() -> bool:
    return os.environ.get("RETOUCH_NO_BLUR_THAP", "").strip().lower() in ("1", "true", "yes", "on")


def _gblur(img: np.ndarray, sigma: float) -> np.ndarray:
    """
    Gaussian theo SIGMA (không theo kernel).

    `core.blur` nhận kernel rồi để OpenCV suy ra sigma, tiện cho bán kính lớn nhưng ở đây
    không dùng được: biên dải tần phải là một tỉ lệ CHÍNH XÁC của IPD, mà ánh xạ kernel→sigma
    của OpenCV lượng tử hoá theo bước 2px. Ở proxy IPD 95px, hai biên dải chỉ cách nhau vài
    pixel — lượng tử hoá đó đủ để làm sập dải trung xuống rỗng.

    ĐƯỜNG KIM-TỰ-THÁP CHO σ LỚN (23/08/2026) — vì sao đây là chỗ đắt nhất của cả lượt xuất.
    Sigma tỉ lệ IPD, nên ở khổ xuất 45 MP `_blur_can(sigma_lo * _LIFT_SIGMA_K)` ra **σ = 225,28
    trên (5582×5074×3)** và MỘT lời gọi đó chiếm **8 257 ms = 15,3 % cả lượt xuất ảnh
    `BCPP_03062026_L3_8`** (đo 23/08, `do_gblur_log.py`). Kernel của cv2 là 8σ+1 = 1 803 tap:
    chi phí tuyến tính theo σ, và σ tuyến tính theo IPD — tức node này KHÔNG co theo bất kỳ
    tối ưu nào khác, nó chỉ to lên theo máy ảnh.

    Thay bằng: thu nhỏ 1/k → blur σ/k → phóng lại. Đúng về mặt toán vì Gaussian bất biến theo
    tỉ lệ; giá phải trả là méo do lấy mẫu, và méo đó nhỏ khi σ/k còn lớn (giữ sàn 16).

    **ĐỆM BIÊN LÀ BẮT BUỘC, KHÔNG PHẢI TỐI ƯU.** Bản thu-nhỏ trần (không đệm) đo được
    **max|Δ| 172/255 và 21 % pixel lệch quá 1 mức u8** trên ảnh cạnh cứng — toàn bộ nằm ở LỀ.
    Nguyên nhân: `BORDER_REPLICATE` của cv2 nhân bản HÀNG GỐC ra ngoài, còn bản thu nhỏ nhân
    bản TRUNG BÌNH k hàng đầu; hai thứ đó khác nhau đúng bằng biên độ cạnh. Đệm sẵn 4σ bằng
    chính `BORDER_REPLICATE` TRƯỚC khi thu nhỏ thì hai đường nhìn thấy cùng dữ liệu ngoài mép.
    Đệm theo BỘI SỐ của k (và kéo dài cạnh cho chia hết k) để lưới mẫu trùng khít — không còn
    lệch dưới-pixel do `(w+k-1)//k` làm tròn.

    SỐ ĐO SAU KHI ĐỆM (23/08, năm đầu vào gồm cả ca xấu nhất — bàn cờ 1px/128, nhiễu trắng,
    bậc thang, góc phần tư có cạnh CHẠM biên):

        đầu vào                 σ        k    cv2      thấp     ×      max|Δ|/255   >1 u8
        mảnh mặt thật 3 kênh    75,09    4    1 125    67       16,7×  0,0001       0,0000 %
        mảnh mặt thật 3 kênh   225,28   14    8 675    96       90,3×  0,0002       0,0000 %
        bàn cờ 1px/128         225,28   14    2 947    36       83,1×  0,0708       0,0000 %
        nhiễu trắng             75,09    4      430    24       18,0×  0,0747       0,0000 %
        góc phần tư            225,28   14    3 177    43       74,4×  0,0773       0,0000 %

    Tức: **KHÔNG một pixel nào lệch quá 1 mức u8 ở bất kỳ đầu vào nào đã thử**, và ca thật
    lệch 0,0002/255 — thấp hơn ngưỡng nhìn bốn bậc độ lớn. Đây là con số phải mang đi duyệt
    thước A-1 (§A-1 of `docs/BAY-RETOUCH.md`), và nó áp cho CẢ hai đường: preview và export
    dùng chung hàm này nên hai đường vẫn khớp nhau như hôm nay — bất biến «duyệt nháp = nhận
    xuất» KHÔNG bị đụng tới.

    Tắt bằng `RETOUCH_NO_BLUR_THAP=1` nếu cần đối chứng hoặc nghi ngờ chính phép xấp xỉ.
    """
    s = float(max(sigma, 1e-3))
    if s < _THAP_NGUONG_SIGMA or _thap_tat():
        return cv2.GaussianBlur(img, (0, 0), s, borderType=cv2.BORDER_REPLICATE)

    k = max(2, int(s // _THAP_SAN_SIGMA))
    h, w = img.shape[:2]
    # Lề phải PHỦ ĐỦ bán kính kernel thật của cv2 — dùng đúng `_ban_kinh_gauss`, không ước
    # lượng "4 sigma" tròn trịa (cùng lý do đã ghi ở hàm đó).
    r = _ban_kinh_gauss(s)
    pad = -(-r // k) * k                      # làm tròn LÊN bội số k
    ph, pw = (-(h + 2 * pad)) % k, (-(w + 2 * pad)) % k
    big = cv2.copyMakeBorder(img, pad, pad + ph, pad, pad + pw, cv2.BORDER_REPLICATE)
    bh, bw = big.shape[:2]
    nho = cv2.resize(big, (bw // k, bh // k), interpolation=cv2.INTER_AREA)
    nho = cv2.GaussianBlur(nho, (0, 0), s / k, borderType=cv2.BORDER_REPLICATE)
    lon = cv2.resize(nho, (bw, bh), interpolation=cv2.INTER_LINEAR)
    return np.ascontiguousarray(lon[pad:pad + h, pad:pad + w])


def _ban_kinh_gauss(sigma: float) -> int:
    """
    Bán kính kernel mà `cv2.GaussianBlur` TỰ SUY cho ảnh float khi ksize=(0,0):
    ksize = cvRound(sigma·8 + 1) | 1. Phải tính đúng con số này chứ không ước lượng "4 sigma"
    tròn trịa: lề của hộp cần-tính (xem `reduce`) dựa vào nó, và lề hụt MỘT pixel là một hàng
    pixel sát mép hộp đọc nhầm biên replicate của mảnh cắt thay vì hàng xóm thật — tức ảnh đổi.
    `round` của Python và `cvRound` của OpenCV cùng làm tròn half-to-even trên cùng một double;
    +2 là lề an toàn cho khác biệt nền tảng, thừa thì chỉ tốn thêm vài hàng pixel tính dư.
    """
    s = float(max(sigma, 1e-3))
    return (int(round(s * 8.0 + 1.0)) | 1) // 2 + 2


def _work_box(face: Face, shape: tuple[int, int]) -> tuple[int, int, int, int]:
    """Hộp pixel bao mọi vùng nếp nhăn, suy từ hình học khuôn mặt. Trả (y0, y1, x0, x1)."""
    u0, u1, v0, v1 = _WORK_BOX
    corners = np.array([[u0, v0], [u1, v0], [u0, v1], [u1, v1]], np.float32)
    xy = face.from_canonical(corners)          # có tính cả roll, nên ảnh nghiêng vẫn đủ bao
    h, w = shape
    x0 = int(max(0, np.floor(xy[:, 0].min())))
    x1 = int(min(w, np.ceil(xy[:, 0].max()) + 1))
    y0 = int(max(0, np.floor(xy[:, 1].min())))
    y1 = int(min(h, np.ceil(xy[:, 1].max()) + 1))
    if x1 <= x0 or y1 <= y0:                   # mặt nằm gần như ngoài khung
        return 0, h, 0, w
    return y0, y1, x0, x1


def _dau_noi_dung(lat: np.ndarray) -> str:
    """
    Dấu NỘI DUNG chính xác của một lát ảnh, cho khoá memo.

    blake2b trên chính buffer (không `.tobytes()` — lối đó copy thêm một bản 3,26 MB và đo
    được 7,7 ms so với 3,2 ms). `ascontiguousarray` là 0,1 ms: lát của mảng lớn không liền
    khối nên vẫn phải gom một lần, nhưng đó là phần rẻ.

    Kèm `dtype`/`shape` vào dấu: cùng dãy byte mà khác dtype là khác ảnh, và `box` chỉ ghim
    (h, w) chứ không ghim số kênh. Hai giá trị BẰNG NHAU mà khác byte (0.0 và −0.0) cho hai
    dấu khác nhau ⇒ một lượt tính thừa — đúng chiều an toàn: quên/lệch thì
    CHẬM-VÀ-ỒN, không bao giờ NHANH-VÀ-SAI.
    """
    a = np.ascontiguousarray(lat)
    h = hashlib.blake2b(a, digest_size=16)
    h.update(f"{a.dtype.str}|{a.shape}".encode())
    return h.hexdigest()


def _ridge_cached(bgr: np.ndarray, face: Face, t: EngineTuning, mc,
                  box: tuple[int, int, int, int]) -> np.ndarray:
    """
    Bản đồ ridge của hộp cần-tính, memo trong `MaskCache` theo (tham số DÒ × NỘI DUNG LÁT).

    ── VÌ SAO NỘI DUNG PHẢI NẰM TRONG KHOÁ (vá 10/08/2026, lớp bug §1.2) ─────────────────
    `ridge_map` chạy trên `bgr[box]`, mà `bgr` ở đây là ảnh SAU color/blemish — nó đổi theo
    TỪNG KHUNG khi kéo thanh màu, và đổi giữa khung-treo-Telea với khung-poll-đã-đắp-LaMa của
    trạm LaMa nền. Khoá cũ không có một thành phần nội dung nào, nên memo trả bản đồ ridge
    dựng từ MỘT khung khác cho mọi khung sau đó. Đo được 10/08 (bàn đo nháp `do_ridge.py`, không
    còn trong kho; vụ này là dòng 10/08 của `docs/BAY-RETOUCH.md` §K1), kéo temperature
    −40→40, preset nặng @1600, ba ảnh:

        trúng memo 8/9 khung — và MỌI lượt trúng đều là ridge của ảnh khác
        sai số ảnh ra so với bản dựng đúng: max 7,2 · 19,5 · 22,5 /255
        trong khi CHÍNH hiệu ứng wrinkle (tắt↔bật, amount 40) chỉ max 26–35 /255

    Tức đỉnh sai bằng 70–86 % biên độ của chính hiệu ứng, 562–2 388 pixel lệch quá 5/255 —
    KHÔNG phải sai số dưới ngưỡng nhìn. Số 0,63/255 của đợt đo 09/08 chỉ là ca Telea↔LaMa,
    ca hẹp nhất; kéo thanh màu tệ hơn ~35 lần. Đây cũng đúng bệnh mà mask bóp mặt đã trả giá
    80,95/255 và đã vá (xem `pipeline._render_full`, chỗ dựng `rs_caches`).

    ── VÌ SAO VẪN GIỮ MEMO (thay vì bỏ hẳn cho chắc) ────────────────────────────────────
    Vì với khoá ĐÚNG nó vẫn ăn thật, ở ca ảnh NHIỀU MẶT: ô cụm Q là K=1 (từ PHA 3 là K=1
    MỖI PHIÊN — lập luận dưới đây không đổi, hai mặt vẫn chung một ô), hai mặt đập ô
    lẫn nhau nên `_lop_tan_so` chạy lại cả hai mặt MỖI khung kể cả khi kéo thanh wrinkle
    (nội dung không đổi). Đo `do_ridge3.py` trên ảnh 2 mặt, kéo forehead 9 khung: 18 lượt
    `_lop_tan_so`, memo khoá-đúng TRÚNG 14/18 (mỗi lượt trúng đỡ ~15 ms). Ảnh một mặt thì
    memo này gần như không bao giờ ăn (0/9) — tầng trên `_LOP_MEMO` đã chặn hết đường lặp
    bằng phép so byte `src`, nên kéo thanh wrinkle chỉ gọi tới đây ĐÚNG một lượt cho cả cú
    kéo. Nói cách khác memo ở đây là cái van cho ca nhiều mặt, không phải cho ca một mặt.

    ── GIÁ ────────────────────────────────────────────────────────────────────────────────
    Băm 3,2–4,4 ms mỗi lượt gọi (lát 3,26 MB float32 @1600). Ridge tính lại 10,3–15,0 ms —
    KHÔNG phải ~100 ms như docstring cũ ghi: con số đó có từ thời ridge chạy trên cả hộp làm
    việc, còn từ đợt hộp cần-tính (02/08/2026) `box` đã là hộp-cần-tính-nới-lề, nhỏ hơn nhiều.
    Tổng phần đội thêm nằm trong 2–3 % khung ở mọi kịch bản đã đo.

    Có đường lui nếu `mc` không phải MaskCache thật (test, hoặc bản mock).
    """
    y0, y1, x0, x1 = box
    # Gamma DÒ = gamma núm × hệ số cục bộ — xem chú thích `_DET_GAMMA_K`. Núm vẫn tỉ lệ
    # thuận; `ridge_map` gọi từ auto.py/harness ngoài module này KHÔNG bị nhân.
    det = dataclasses.replace(t, wrinkle_gamma=float(t.wrinkle_gamma) * _DET_GAMMA_K)
    lat = np.ascontiguousarray(bgr[y0:y1, x0:x1])
    make = lambda: ridge_map(cv2.cvtColor(lat, cv2.COLOR_BGR2GRAY), face.ipd, det)
    # KHOÁ CACHE PHẢI KÈM MỌI THỨ KẾT QUẢ PHỤ THUỘC VÀO — cả tham số LẪN nội dung ảnh vào.
    # Khoá cố định "wrinkle_ridge" là sai: đổi Frangi gamma trong Control Center mà bản đồ
    # ridge vẫn là bản cũ, nên núm trông như hỏng. Hộp cũng phải vào khoá vì nó đổi theo vùng
    # đang xử lý. Từ đợt hộp cần-tính (02/08/2026) `box` là hộp-cần-tính-nới-lề của `reduce`:
    # vẫn BẤT BIẾN theo giá trị slider (chỉ phụ thuộc TẬP vùng bật — xem ghi chú trong
    # `reduce`). Gamma trong khoá là gamma DÒ hiệu dụng (đã nhân `_DET_GAMMA_K`) — đúng con
    # số `make` dùng. Dấu nội dung đứng CUỐI, xem `_dau_noi_dung`.
    # Khoá là CHUỖI CÓ TIỀN TỐ `wrinkle:ridge:` (cùng khuôn `wrinkle:lama:`) chứ không phải
    # `str(tuple)`: `masks._RIDGE_KEY_PREFIX` nhận họ khoá này để áp trần LRU, và nhận diện
    # bằng repr của tuple thì gãy ngay lần đầu ai đó chèn thêm một trường vào đầu khoá.
    key = "wrinkle:ridge:" + str(
        (box, round(face.ipd, 2), tuple(t.wrinkle_scales), t.wrinkle_beta,
         det.wrinkle_gamma, t.wrinkle_sigma_min_px, _dau_noi_dung(lat)))
    memo = getattr(mc, "_memo", None)
    return memo(key, make) if callable(memo) else make()


def _region_source(mc, name: str) -> np.ndarray:
    """
    Mask nguồn cho MỘT vùng slider: vùng trên MẶT đọc `skin_region`; vùng NGOÀI mặt (neck)
    đọc HỢP của `skin_region` (mép trên, trong miền da mặt) và `body_region` (da cổ thật).

    VÌ SAO PHẢI THÊM `body_region` (căn bệnh đã đo — đừng hồi quy): `masks.skin()` là mask
    DA MẶT, cả ba nhánh của nó đều cắt theo face_oval nới 0.25 IPD + feather 0.10 IPD. Nên
    riêng `skin_region("neck")` = region("neck") × da-mặt chỉ còn 0.7–3.2% diện tích vùng
    cổ — một dải ~20px ngay mép cằm — và slider Neck Wrinkles là no-op với cổ thật (đo
    demo_train_26/27 + BCPP_03062026_L3_8: 0 pixel đổi ở v ≥ 2.0). Nguồn đúng theo hợp
    đồng repo (`masks.body_skin` "Dùng cho ... Neck Wrinkles", faceregions.py: neck không
    giao da mặt) là `MaskCache.body_region` — xem docstring của nó trong masks.py. Lấy HỢP
    hai nguồn vì `body_region` cố ý trừ (1 − da mặt): phần mép cằm thuộc miền editable của
    analyzer và vẫn do `skin_region` phủ — hợp lại thì vùng phủ liên tục từ cằm xuống cổ.

    `getattr` là đường lui cho mc mock trong test, cùng kiểu với `_ridge_cached`.
    """
    if name in masks.OUTSIDE_FACE:
        fn = getattr(mc, "body_region", None)
        if callable(fn):
            return np.maximum(_vung_no(mc, name), fn(name))
    return _vung_no(mc, name)


# -------------------------------------------------------------------------------------------
# NỞ VÙNG THEO SLIDER (B1 chiến dịch Evoto, 08/08/2026)
#
# Các vùng `masks.spec_for` hiệu chỉnh theo MẶT DEMO TRẺ — trên mặt già rãnh thật nằm
# NGOÀI vùng. Đo dấu chân sửa thật của Evoto (zones.npz, Henry-Winkler) trong không gian mặt
# chuẩn: rãnh cười chạy TỪ CÁNH MŨI RA MÁ (u tới 0.83·IPD, cao hơn hẳn ellipse nasolabial —
# chỉ 5.3% năng lượng zone được che); marionette bắt đầu từ KHOÉ MIỆNG (v≈1.0) chứ không phải
# sát cằm (spec cũ tâm v=1.83 — che 13.6%); chân chim lan tới thái dương VÀ xuống má trên
# (u 0.17..0.95, v -0.13..0.58 — che 42.4%); rãnh trán thấp sát mày và cao vượt oval mesh.
#
# SỬA Ở ĐÂY, KHÔNG SỬA masks.REGIONS: blemish/skintone/dodgeburn/panel khác đang ăn chung đa
# giác gốc — nở cho nếp nhăn là việc RIÊNG của module này. Mỗi vùng một ellipse PHỤ trong
# không gian mặt chuẩn, hợp (max) với mask gốc; hệ số neo vào mốc giải phẫu (FaceFrame) nên
# tất định từ `face` — đúng hợp đồng cụm Q không-đọc-amount và `_lop_key`.
#
# KHÔNG nhân clip oval cho ellipse phụ (khác `masks.region`): mask da (`mc.skin`) đã là ranh
# hỗ trợ thật — trán cao nằm NGOÀI oval mesh nhưng vẫn là da (xem `forehead_extension` trong
# masks.skin); nhân clip oval là cắt cụt đúng dải trán mà phép nở nhắm tới (đo: năng lượng
# zone forehead được che tụt 89.2% → 80.6% nếu nhân clip). Mắt/mày/môi đã bị TRỪ ngay trong
# `masks.skin`, mống mắt có `protect` — đo giao vùng cấm của mask-sau-nở trên Henry-Winkler:
# eye ≤ 0.67%, lips ≤ 3.90% (toàn phần perioral gốc có sẵn), nostril ≤ 8.07% (phần nose gốc
# có sẵn, editable của analyzer trừ tiếp lúc nhân lực) — không vùng cấm nào nhận thêm đáng kể.
# -------------------------------------------------------------------------------------------


def _no_spec(face: Face, name: str) -> tuple[float, float, float, float, float] | None:
    """
    Ellipse NỞ (cu, cv, ru, rv, ang — đơn vị IPD, hệ mặt-chuẩn) cho một vùng slider nếp
    nhăn; None nếu vùng không nở (glabella/neck/perioral — perioral gốc đã che 91.3% năng
    lượng zone Evoto, đừng phá). Mọi hệ số dưới đây CHỐT bằng đo độ phủ dấu chân Evoto
    (zones.npz) trên Henry-Winkler: % năng lượng ridge của zone nằm trong mask>0.05.
    """
    f = masks.FaceFrame(face)

    if name == "forehead":
        # Rãnh ngang trán: zone v -0.88..-0.25, u ±0.91 — ellipse gốc (c_v=-0.57, rv=0.285,
        # ru=1.008) hụt cả mép dưới (sát mày) lẫn hai thái dương. Nở: đỉnh vượt oval_top
        # 0.10 (dải trán cao ngoài mesh), đáy brow_top+0.10 (sát mày — skin đã trừ lông
        # mày), ru đo mép oval ở dưới tâm một chút (trán thon dần lên đỉnh).
        # Che đạt: 37.9% → 89.2% năng lượng / 94.0% pixel (đo bản ×1.05).
        #
        # ×1.25 + MAX HAI BÊN thay ×1.05 một bên (GAP §7a, đóng 09/08/2026): ellipse ×1.05
        # thon về hai đáy nên GÓC THÁI DƯƠNG có ridge mạnh trên da thật (skin 0.90–0.98)
        # chỉ nhận trọng số vùng 0.41–0.68 — att DA THẬT forehead_100 kẹt 0.575 dưới đích
        # 0.60 dù mask da SAU4 đã phủ đủ. Quét ×{1.05,1.12,1.18,1.25,1.32} trên Henry
        # (harness Evoto, subprocess từng ứng viên vì memo tầng Q không khoá _no_spec):
        # da-thật 0.575→0.592→0.601→0.607→0.610 — bão hoà từ 1.25, lấy 1.25 để khỏi ăn
        # thêm lãnh địa chân chim. Kèm: zone 0.589→0.670, spill 0.010→0.015/255 (đuôi
        # feather 0.35 ra mép — dưới ngưỡng thấy), eye/glabella lân cận KHÔNG đổi (khác
        # slider, đo cùng phiên). Max hai bên vì mặt quay làm mép bên xa co lại —
        # lấy mỗi bên "l" là hụt thái dương bên kia (cùng bài học `nose_u`).
        top, bot = f.oval_top - 0.10, f.brow_top + 0.10
        cv_ = (top + bot) / 2
        ru = max(abs(f.oval_u_at(cv_ + 0.15, "l")), abs(f.oval_u_at(cv_ + 0.15, "r"))) * 1.25
        return (0.0, cv_, ru, max((bot - top) / 2, 0.12), 0.0)

    if name in ("crowsfeet_l", "crowsfeet_r"):
        # Chân chim thật lan TỪ đuôi mắt ra thái dương VÀ xuống má trên lẫn dưới mắt trong
        # (zone u 0.17..0.95, v -0.13..0.58) — ellipse gốc (r 0.23×0.19) chỉ ôm đuôi mắt.
        # Tâm dời ra ngoài-dưới theo bề rộng mắt w; bán kính 2.20w × 1.90w.
        # Che đạt: 42.4% → 89.0% năng lượng / 88.8% pixel (∧editable còn 88.1%).
        s = name[-1]
        c = f.eye_c(s)
        w = f.eye_half_w(s)
        return (c[0] + f.side(s) * 0.55 * w, f.eye_bottom(s) + 0.75 * w,
                w * 2.20, w * 1.90, -20 * f.side(s))

    if name == "nose":
        # Nếp «bunny lines» nằm trên SỐNG MŨI cao (zone v -0.03..0.65) — vùng nose gốc tâm
        # v=0.75 hụt gần hết (che 19.8%). Ellipse phụ phủ từ ngang khoé mắt xuống giữa mũi.
        # Che đạt: 19.8% → 97.3% năng lượng / 95.4% pixel.
        nose_top = float(f.nose[:, 1].min())
        v_top = (f.eye_bottom("l") + f.eye_bottom("r")) / 2 - 0.16
        v_bot = nose_top + 0.40
        return (0.0, (v_top + v_bot) / 2, f.nose_half_w * 0.70,
                max((v_bot - v_top) / 2, 0.14), 0.0)

    if name in ("nasolabial_l", "nasolabial_r"):
        # Rãnh cười mặt già KHÔNG đi cánh-mũi→khoé-miệng như ellipse gốc: nó bắt đầu BÊN cạnh
        # cánh mũi (u≈nose_u·1.3, cao hơn nose_bottom 0.31) rồi chạy chéo RA MÁ tới ngang
        # mép môi trên (u≈lips_half_w·1.55) — zone u 0.47..0.83, v 0.63..1.16, ellipse gốc chỉ
        # che 5.3%. Ellipse dựng đúng theo trục đoạn p0→p1 đó (cùng đại số với ellipse gốc).
        # Che đạt: 5.3% → 99.6% năng lượng / 97.0% pixel.
        s = name[-1]
        p0 = np.array([f.nose_u(s) * 1.30, f.nose_bottom - 0.31], np.float32)
        p1 = np.array([f.side(s) * f.lips_half_w * 1.55, f.lips_top], np.float32)
        c = (p0 + p1) / 2
        d = p1 - p0
        ang = float(np.degrees(np.arctan2(d[1], d[0]))) - 90.0
        return (float(c[0]), float(c[1]), 0.16,
                max(float(np.linalg.norm(d)) / 2 + 0.06, 0.14), ang)

    if name in ("cheek_l", "cheek_r"):
        # Nếp má mặt già kéo XUỐNG tận ngang hàm (zone v tới 1.76; đáy ellipse gốc 1.11 —
        # che 50.4%). Giữ nguyên neo ngang của ellipse gốc, chỉ hạ đáy xuống lips_bottom+0.16.
        # Che đạt: 50.4% → 97.3% năng lượng / 97.7% pixel.
        s = name[-1]
        v_top = f.eye_bottom(s) + 0.10
        v_bot = f.lips_bottom + 0.16
        v_mid_base = (v_top + f.lips_top) / 2      # cùng độ cao ellipse gốc đo mép oval
        u_in = f.nose_u(s) * 0.85
        u_out = f.oval_u_at(v_mid_base, s) * 0.97
        return ((u_in + u_out) / 2, (v_top + v_bot) / 2, abs(u_out - u_in) / 2,
                max((v_bot - v_top) / 2, 0.14), -8 * f.side(s))

    if name in ("marionette_l", "marionette_r"):
        # Rãnh marionette bắt đầu từ KHOÉ MIỆNG (zone v từ 1.01) — ellipse gốc tâm v=1.83 sát
        # cằm, che 13.6%. Kéo đỉnh lên lips_top-0.07, đáy oval_bottom-0.17, nới ngang
        # lips_half_w·0.52 (gốc 0.42). Che đạt: 13.6% → 97.1% năng lượng / 94.8% pixel.
        s = name[-1]
        v_top = f.lips_top - 0.07
        v_bot = f.oval_bottom - 0.17
        return (f.side(s) * f.lips_half_w * 1.05, (v_top + v_bot) / 2,
                f.lips_half_w * 0.52, max((v_bot - v_top) / 2, 0.14), -12 * f.side(s))

    return None


def _vung_no(mc, name: str) -> np.ndarray:
    """
    Mask vùng ĐÃ NỞ cho riêng module nếp nhăn = max(skin_region gốc, ellipse nở × mask da).

    Tất định từ (face, hằng số module) — không đọc amount, đúng hợp đồng cụm Q; memo trong
    MaskCache nên sống trọn phiên kéo. Đường mock/test (mc không có `face`/`_memo`) trả
    nguyên `skin_region` — hành vi cũ, không nở.
    """
    face = getattr(mc, "face", None)
    memo = getattr(mc, "_memo", None)
    spec = _no_spec(face, name) if face is not None else None
    if spec is None or not callable(memo):
        return mc.skin_region(name)

    def make() -> np.ndarray:
        # ═══ ELLIPSE NỞ CHỈ TÍNH TRONG HỘP HỖ TRỢ — ảnh ra KHÔNG ĐỔI MỘT BIT (27/08) ═══
        # VÌ SAO: bản trước gọi `_ellipse` + nhân `mc.skin` trên CẢ khung 8192×5464 cho MỖI
        # vùng, bất kể mặt nhỏ 27% khung — đo 27/08 (do_truoc.json): cụm `_vung_no` 3 056 ms
        # /ảnh mặt lớn · 685 ms /ảnh mặt nhỏ, phần lớn là các phép từng-pixel ngoài vùng nở.
        # Ellipse của `_ellipse_cpu` về ĐÚNG 0 (clip, không phải tiệm cận) khi khoảng cách
        # chuẩn hoá d ≥ 1 + soft·(1−soft): ngoài đó t = clip((1−d)/soft + (1−soft)) ≤ 0.
        # `canonical_grid` là quay + chia IPD (đẳng cự sau khi nhân lại IPD), nên hỗ trợ nằm
        # trọn trong đĩa pixel bán kính IPD·D0·max(ru, rv) quanh tâm ellipse chiếu ngược về
        # ảnh — cắt về hộp đó (nới lề chống làm tròn float32 của lưới) rồi dán vào bản sao
        # `skin_region` là CÙNG từng phép, CÙNG thứ tự, trên đúng những pixel có tiếng nói.
        # Đối chứng trùng bit: sha256 file xuất 2 ảnh BCPP 45 MP preset nặng + so mảng
        # từng-call cũ↔mới (đo 27/08, mũi E3: 13 vùng × 2 ảnh, 0 lệch).
        cu, cv_, ru, rv, _ang = spec
        h, w = mc.shape
        ipd = float(face.ipd)
        d0 = 1.0 + 0.35 * (1.0 - 0.35)               # biên hỗ trợ của smoothstep, soft=0.35
        ban_kinh = ipd * d0 * max(ru, rv) + max(4.0, 0.01 * ipd)
        c_r, s_r = np.cos(-face.roll), np.sin(-face.roll)
        # Nghịch đảo đúng phép của `canonical_grid`: u=(dx·c−dy·s)/ipd, v=(dx·s+dy·c)/ipd
        # ⇒ dx = ipd(c·u + s·v), dy = ipd(−s·u + c·v).
        cx = float(face.center[0]) + ipd * (c_r * cu + s_r * cv_)
        cy = float(face.center[1]) + ipd * (-s_r * cu + c_r * cv_)
        y0 = max(int(np.floor(cy - ban_kinh)), 0)
        y1 = min(int(np.ceil(cy + ban_kinh)) + 1, h)
        x0 = max(int(np.floor(cx - ban_kinh)), 0)
        x1 = min(int(np.ceil(cx + ban_kinh)) + 1, w)
        # Bản SAO — mảng của `skin_region` nằm trong memo MaskCache, cấm ghi tại chỗ.
        out = mc.skin_region(name).copy()
        if y0 < y1 and x0 < x1:
            gu, gv = mc.grid
            # `ascontiguousarray`: lát cắt lưới là view có sải bước — đường GPU của
            # `_ellipse` (mlx) cần buffer liền khối; phép tính từng-pixel không đổi bit.
            extra = (masks._ellipse((h, w), face, spec, 0.35,
                                    (np.ascontiguousarray(gu[y0:y1, x0:x1]),
                                     np.ascontiguousarray(gv[y0:y1, x0:x1])))
                     * mc.skin[y0:y1, x0:x1])
            vung = out[y0:y1, x0:x1]
            np.maximum(vung, extra, out=vung)
        return out

    return memo(f"wrinkle:vung_no:{name}", make)


def _weights(p, mc, editable: np.ndarray | None = None,
             bo_qua: tuple = ()) -> np.ndarray:
    """
    Gộp 10 slider thành MỘT bản đồ cường độ.

    Gộp bằng `maximum` chứ không cộng dồn: các vùng chồng lấn nhau (trán chồng glabella, má
    chồng rãnh cười), và cộng lại thì đúng chỗ chồng lấn bị xử lý gấp đôi — ra một vệt đậm
    hình thấu kính, đúng ở chỗ dễ thấy nhất.

    KẸP `editable` THEO NGUỒN, KHÔNG KẸP TOÀN BỘ. `editable` của analyzer dựng từ
    `mc.skin × mc.protect × nostril` — một hợp đồng DA MẶT, bằng 0 trên cổ thật. Bản trước
    min() nó lên cả bản đồ nên trên ĐƯỜNG PIPELINE slider neck chỉ còn dải ~20px dưới cằm
    (đo demo_train_26: 121 px, 0 pixel ở v ≥ 0.05 IPD dưới cằm). Cách đúng theo đúng ngữ
    nghĩa của từng mask:

        • phần TRÊN MẶT (`skin_region`) — kẹp `editable` như cũ; đây đúng là miền analyzer
          quản và test shared-protection canh.
        • phần NGOÀI MẶT (`OUTSIDE_FACE` → `body_region`) — KHÔNG kẹp bằng editable da mặt
          (min với mask bằng-0-trên-cổ là bóp về 0), vì chính `body_region` đã là editable
          của miền đó: `region × protect × body_skin × (1 − da mặt)` — tóc, áo, phông và
          mống mắt đã bị loại ngay trong công thức, xem docstring `MaskCache.body_region`.

    Gate corpus (`bench/retouch_contact_sheet.py`) cộng `body_region("neck")` vào activity
    y như nó vẫn cộng tóc-bay-ngoài-mảnh-cắt — không cộng thì mọi pixel cổ hợp lệ bị đếm
    là `outside_mask` (bài học 23/24 row đỏ của vòng trước). Lưu ý giữ nguyên: KHÔNG đưa
    vùng cổ vào editable của `strayhair.detect` — analyzer editable vẫn là da mặt, dây
    chuyền/viền áo trên cổ là "đường mảnh dài" hoàn hảo với detector tóc.
    """
    w_face = np.zeros(mc.shape, np.float32)
    w_body = np.zeros(mc.shape, np.float32)
    for field, regions in SLIDER_REGIONS.items():
        # `bo_qua` (phản biện 08/08 — rò LaMa chéo thanh): bản đồ RAMP LaMa phải dựng từ
        # riêng các thanh DA được phép inpaint — thanh mắt (cấm LaMa theo phán quyết 30/07)
        # mà lọt vào tử số là cheek=1 + eye=100 đẩy ô LaMa má lên 0.906 lực (đo 30.9/255
        # trong giao má∩đuôi-mắt). Chỉ đường ramp truyền tham số này; wsub chính giữ nguyên.
        if field in bo_qua:
            continue
        # Mũ `_CONG_AMOUNT` khớp cặp 50/100 của Evoto — xem chú thích hằng số. Đơn điệu,
        # 0 vẫn là 0 (nhánh return-sớm của `reduce` không đổi), 100 vẫn là 1.
        amount = norm(float(getattr(p, field, 0.0))) ** _CONG_AMOUNT
        if amount <= 0.0:
            continue
        for name in regions:
            # `_vung_no` chứ không phải `skin_region` trần (B1 08/08/2026): vùng slider của
            # nếp nhăn đã NỞ theo dấu chân rãnh thật — xem khối chú thích `_no_spec`.
            np.maximum(w_face, _vung_no(mc, name) * amount, out=w_face)
            if name in masks.OUTSIDE_FACE:
                fn = getattr(mc, "body_region", None)
                if callable(fn):
                    np.maximum(w_body, fn(name) * amount, out=w_body)
    if editable is not None:
        w_face = np.minimum(w_face, np.asarray(editable, np.float32))
    return np.maximum(w_face, w_body)


# -------------------------------------------------------------------------------------------
# WRINKLE Q LAYER — track A tier 3, the second "cheap and safe" precomputed layer
#
# The final write of `reduce` is  sub − mid0·k + lift0·k  with  k = soft0 ⊙ wsub ⊙ max_reduce.
# EXCEPT `wsub` (slider weights), nothing in it reads slider values: ridge (cached in MaskCache),
# dilate + feather, the depth gate, region normalisation, two or three Gaussian bands — they depend
# only on (stage input, face, tuning, the SET of active regions, editable). The memo keeps exactly
# that cluster (soft0 · mid0 · lift0 · the compute box); the tail in `reduce` re-runs `k0`/`res0`/the
# two clips VERBATIM — so a hit is BIT-identical to the uncached path (max|Δ| == 0.0 on 3 photos ×
# many slider levels). Same machine @1600, ridge warm, p50 over a 16-frame drag: stage
# 52.8–174.1 ms → warm 10.6–18.9 ms (5.0–9.2×; the remaining tail is full-frame `_weights` +
# k0/res0/clip on the slice — amount-dependent, not memoisable).
#
# EXPIRY RULES — four sides:
#   · STAGE INPUT compared BYTE BY BYTE (`color._DoanMemo` pattern): dragging an EARLIER slider
#     (exposure, foundation, blemish…) changes bytes ⇒ full rebuild. Without expiry the layer would
#     be off by 1.5–4.4/255; here it expires on the image content itself.
#   · The SET of active regions `active` is in the key: changing it changes the `ref`/`floor`
#     percentile sample and the compute box (4.49/255 if interpolated). Crossing 0 means REBUILD,
#     never interpolate; changing a slider VALUE within the same set leaves the box and Q unchanged
#     (see the `wregion` note below — the support of `wsub` does not depend on amplitude), so a hit
#     is CORRECT.
#   · `editable` is byte-compared — it clips the support of `wsub`, i.e. it defines the compute box.
#   · FACE (pts/oval/irises/regions) + all of `EngineTuning` (`astuple` — over-capturing can only
#     cause a needless miss, never a wrong hit).
# -------------------------------------------------------------------------------------------

#: Công tắc chung của track A — cùng biến với lớp bóng dầu trong skintone.py.
_LAYER_OFF = os.environ.get("RETOUCH_NO_LAYER_CACHE") == "1"

#: Chẩn đoán từng ô LaMa (điểm, nghiệm thu, đậu/rớt) đi ở cấp DEBUG — cầu `logging` đổ về
#: `engine.log` khi `RETOUCH_LOG_LEVEL=DEBUG`; mặc định im và không tốn phép tính nào.
_LOG = logging.getLogger(__name__)

#: Trần khổ được memo — cùng con số với `noise._FIELD_MEMO_MAX_PX` và lớp bóng dầu.
_LAYER_MAX_PX = 2_300_000


class _LopMemo:
    """Một ô memo K=1 của cụm Q — khuôn y hệt `color._DoanMemo`.

    TỪ 10/08/2026 (UNIFY PHA 3) ô này SỐNG THEO PHIÊN (`pipeline.OMemoPhien` giữ một cái
    cho mỗi `Session`), ô module `_LOP_MEMO` bên dưới chỉ còn là Ô DỰ BỊ cho đường
    xuất/tile/bench/test. Đồng thời phần TRẠM ĐIỀU PHỐI LaMa nền (`want`/`worker`/`doi_ts`)
    được TÁCH RA khỏi lớp này sang `_TramLamaLop` — xem lý do ở đó.

    Ô còn giữ đúng vai cũ với LaMa: khi preview nét trượt memo, `_lop_qua_memo` cất NGAY
    tuple tần-số vào `lop` với `pending=True`, xếp job lên trạm, và luồng nền tính nốt ba ô
    LaMa rồi ghi đè `lop` — SO `src`/`key` trước khi ghi, key đổi giữa chừng thì vứt (đúng
    luật hết-hạn bốn mặt của memo, không thêm luật mới)."""

    __slots__ = ("lock", "src", "edit", "hair", "key", "lop", "pending")

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.src: np.ndarray | None = None    # bản sao ảnh vào tầng, chỉ-đọc
        self.edit: np.ndarray | None = None   # bản sao editable (None nếu không truyền)
        self.hair: np.ndarray | None = None   # bản sao mask tóc con (None nếu không truyền)
        self.key: tuple | None = None
        # (ny0, ny1, nx0, nx1, soft0, mid0, lift0, lama_patch, lama_w, lama_wl) — ba phần
        # tử cuối là None khi lượt đó không có ô LaMa (model thiếu/không rãnh sâu/lỗi).
        self.lop: tuple | None = None
        #: `lop` hiện tại là bản TẦN-SỐ chờ luồng nền đắp LaMa — meta khai `lamaPending`.
        self.pending: bool = False

    def clear(self) -> None:
        """Nhả ô. `pipeline` gọi khi phiên mất quyền giữ ô hoặc bị đuổi.

        KHÔNG đụng hàng đợi của trạm: một job đang bay giữ `src_snap` riêng và khi về sẽ
        thấy `cell.src is not src_snap` ⇒ tự vứt kết quả. Đó đã là đường phòng thủ có sẵn
        cho ca «memo bị lượt render khác chiếm», nay dùng lại nguyên xi cho ca «phiên chết»."""
        with self.lock:
            self.src = self.edit = self.hair = self.key = self.lop = None
            self.pending = False


#: Ô DỰ BỊ TOÀN-TIẾN-TRÌNH — chỗ ở cũ (trước PHA 3 là ô DUY NHẤT). `tests/test_layer_cache.py`
#: soi thẳng vào nó; đường xuất/tile/bench (không có `Session`) vẫn dùng nó y như trước.
_LOP_MEMO = _LopMemo()


def tao_memo() -> _LopMemo:
    """Ô memo cụm Q RIÊNG cho một phiên (UNIFY PHA 3 — `pipeline.OMemoPhien` gọi).

    Lý do dời chỗ ở: K=1 toàn-tiến-trình nghĩa là liếc ảnh B rồi về ảnh A phải dựng lại cụm
    Q (đo T1: khung đầu quay lại 1 036–1 128 ms), và tầng nháp 600 xen giữa tầng nét
    1600 cũng đập ô như thế (T2). Vòng đời gắn `Session`: phiên bị LRU đuổi thì ô đi theo.
    """
    return _LopMemo()


class _TramLamaLop:
    """TRẠM ĐIỀU PHỐI LaMa nền của cụm Q — TOÀN TIẾN TRÌNH, KHÔNG theo phiên.

    VÌ SAO TÁCH KHỎI `_LopMemo` (UNIFY PHA 3): ô memo dời vào `Session`, mà bất biến của
    trạm là «MỘT luồng nền cho cả tiến trình». Để `worker` nằm trong ô là mỗi phiên đẻ một
    luồng LaMa — 6 phiên là 6 luồng ORT tranh CPU với chính chuỗi render, đúng thứ gate
    `_LAMA_NEN_YEN_S` sinh ra để dập. `doi_ts` cũng phải chung: người dùng kéo Ở PHIÊN NÀO
    thì worker cũng phải im ở MỌI phiên, vì CPU chỉ có một bộ.

    `want` khoá theo (Ô, key) chứ không theo key trần: hai phiên (ảnh A / ảnh B, nét / nháp)
    có thể cùng lúc treo job, và job của phiên này không được đè job của phiên kia. Ô đi
    THẲNG trong khoá — vừa là danh tính vừa là tay cầm để worker ghi kết quả về đúng chỗ;
    trần 8 suất giữ cho việc «giữ ô sống thêm một nhịp» không thành đường rò RAM.
    """

    __slots__ = ("lock", "want", "worker", "doi_ts")

    def __init__(self) -> None:
        self.lock = threading.Lock()
        #: {(ô, key): (ô, src_snap, key, lop_tần-số, job)} — cùng (ô, khoá) thì bản mới nhất
        #: THAY bản cũ (job cũ huỷ ngầm), khác thì xếp cạnh nhau. Vì sao không phải sâu-1:
        #: ảnh NHIỀU MẶT là nhiều khoá đan xen trong một khung — sâu-1 để mặt render sau đè
        #: job mặt trước vĩnh viễn, LaMa mặt A không bao giờ được tính và `lamaPending` không
        #: bao giờ tắt. Ô LaMa tính xong nằm trong memo nội-dung của MaskCache từng mặt, nên
        #: dù bản ghi K=1 bị mặt khác chiếm, lượt render sau vẫn GHÉP lại được qua thăm-dò
        #: `chi_memo` — xem `_lop_qua_memo`.
        self.want: dict = {}
        #: Luồng nền ĐANG sống (None nếu chưa/đã xong) — bất biến «một luồng nền/tiến trình».
        self.worker: threading.Thread | None = None
        #: `time.monotonic()` của lượt TRƯỢT memo gần nhất (= nguồn/khoá vừa đổi = người dùng
        #: đang kéo gì đó). Gate «lặng-mới-tính» của worker đọc nó — xem `_LAMA_NEN_YEN_S`.
        #: Lượt TRÚNG (kể cả trúng-đang-treo do app poll `lamaPending`) CỐ Ý không đóng dấu:
        #: poll 400 ms mà cũng đóng dấu thì worker không bao giờ được chạy — treo vĩnh viễn.
        self.doi_ts: float = 0.0


#: THỨ TỰ KHOÁ, một chiều duy nhất: `ô.lock` → `_TRAM.lock`. Mọi chỗ cần cả hai đều lấy ô
#: trước (xem `_lop_qua_memo`); worker thì cầm hai khoá RỜI NHAU (trạm để nhấc job, ô để ghi
#: kết quả) nên không có chiều ngược. Đảo chiều ở bất kỳ đâu là deadlock giữa một render và
#: luồng nền — kiểm bằng mắt là đủ vì cả hai khoá chỉ xuất hiện trong file này.
_TRAM = _TramLamaLop()

#: Cờ THEO LUỒNG «lượt render vừa rồi trả khung tần-số, LaMa đang tính ở nền». Thread-local
#: chứ KHÔNG phải biến module trần (cùng khuôn `reshape.LAST_GUARD` từ 26/09): quyết định BỎ-QUA-CACHE của
#: pipeline đọc cờ này, mà một render draft chạy song song trên luồng khác không được phép
#: xoá cờ của khung nét đang trả dở — meta thì sai một nhịp còn chịu được, cache đóng đinh
#: khung thiếu LaMa dưới đúng bộ params thì không.
_TLS = threading.local()


def lama_pending() -> bool:
    """Khung render GẦN NHẤT TRÊN LUỒNG NÀY có đang thiếu ô LaMa (nền đang tính) không.

    Pipeline đọc nó ở HAI chỗ: (1) `render_preview` khai `lamaPending` trong meta để app
    xin lại sau ~400 ms; (2) `apply`/`_stages` GẮN NHÃN pending cho ô geom/portrait khi put
    (khung pending VẪN VÀO đệm — bản tần-số là bản hợp lệ
    của trạng thái «LaMa chưa về»; ô pending sống theo `lama_moc()`, worker ghi memo xong là
    số-đời tăng và ô tự trượt, nên không còn cửa «trúng đệm nhận khung thiếu LaMa vĩnh viễn»
    mà một luật chặn-cả-khung sẽ phải đề phòng). Gọi `clear_lama_pending()` trước mỗi render."""
    return bool(getattr(_TLS, "lama_pending", False))


def clear_lama_pending() -> None:
    """Xoá cờ pending của LUỒNG NÀY — `render_preview` gọi trước khi render, cùng nhịp với
    `reshape.LAST_GUARD.clear()`."""
    _TLS.lama_pending = False


def mark_lama_pending() -> None:
    """Dựng cờ pending của LUỒNG NÀY từ BÊN NGOÀI wrinkle — cho lượt render TRÚNG ô đệm
    bản pending (UNIFY PHA 2): lượt đó không chạy `reduce` nên không ai dựng cờ, mà meta
    `lamaPending` phải vẫn true để app tiếp tục poll; app ngừng poll là khung thiếu LaMa
    đứng trên màn tới lần kéo kế tiếp. Chỉ `GeomCache.get`/`PortraitCache.get` được gọi."""
    _TLS.lama_pending = True


#: SỐ-ĐỜI KẾT QUẢ LaMa NỀN (nonce, UNIFY PHA 2). Tăng MỖI khi worker nền ghi xong ô LaMa vào
#: memo nội-dung MaskCache. Ô đệm khung Portrait/Geom mang bản PENDING đóng dấu số-đời lúc
#: dựng: số-đời tăng ⇒ ô tự trượt ở lượt get kế ⇒ lượt đó dựng bản đầy từ memo (rẻ — cụm Q
#: trúng, chỉ ghép). Khoá hai ô đó CHỈ theo params nên không tự phân biệt pending/đầy — số-đời
#: này là cái phân biệt. Đơn điệu tăng, không bao giờ reset (reset là mở lại cửa ghim bản thiếu).
_LAMA_MOC = 0


def lama_moc() -> int:
    """Số-đời hiện tại của kết quả LaMa nền — pipeline đọc để (1) đóng dấu ô đệm khung ở đầu
    `apply` (TRƯỚC khi dựng — đóng dấu sau là ghim được bản thiếu dưới số-đời mới nếu worker
    về giữa chừng), (2) kiểm ô pending còn hợp lệ trong `get`. Đọc int thuần — không khoá."""
    return _LAMA_MOC


def tang_lama_moc() -> None:
    """Tăng số-đời SAU khi kết quả LaMa đã nằm yên trong memo nội-dung (thứ tự bắt buộc:
    memo trước, số-đời sau — ngược lại thì lượt render xen giữa thấy số mới mà memo chưa có,
    dựng lại vẫn thiếu và bị đóng đinh dưới số mới). Trạm nền NÀO ghi memo xong cũng phải gọi
    — hôm nay là `_lama_nen_worker`; trạm blemish (Pha 1) nhập chung cờ pending thì gọi theo.

    Khoá là `_TRAM.lock` chứ không phải khoá của một ô memo (đổi từ PHA 3): ô nay theo phiên,
    còn số-đời là của CẢ TIẾN TRÌNH — lấy khoá của một ô bất kỳ ra canh một biến toàn cục là
    đúng-nhờ-may. Gọi hàm này KHI ĐANG CẦM `_TRAM.lock` là tự khoá mình (Lock không tái nhập);
    cả hai trạm đều gọi nó NGOÀI mọi khoá."""
    global _LAMA_MOC
    with _TRAM.lock:
        _LAMA_MOC += 1
    # CORE-01 (18/09) — BÁO NGƯỜI ĐANG CHỜ, NGOÀI khoá trạm: `_MOC_DK` có khoá RIÊNG, không bao giờ cầm
    # chồng với `_TRAM.lock` hay khoá ô nào ⇒ không thêm chiều khoá mới. Xem `cho_lama_moc`.
    with _MOC_DK:
        _MOC_DK.notify_all()


#: ĐẨY «LaMa XONG» THAY CHO HỎI-MỖI-400-ms (CORE-01, 18/09). Biên lai `retouch-1.9-san.json`: sau khung chốt
#: (~0,4 s) app hỏi lại 3 lượt cách nhau 400 ms — hai lượt đầu trúng ô «đang treo» (11–14 ms engine + mã hoá
#: JPEG + đổi `afterUrl` cho ĐÚNG những pixel cũ), và khung ghép thật trễ thêm 0–400 ms vì lượng tử hoá nhịp
#: hỏi (1,43 ↔ 1,95 s cùng một công thức). Route `GET /lama-wait` ngủ trên điều kiện này; worker nền ghi memo
#: xong → `tang_lama_moc()` đánh thức ⇒ app xin khung ghép NGAY. Khoá riêng của điều kiện là khoá DUY NHẤT
#: người chờ cầm — không khoá trạm, không khoá ô, không khoá phiên.
_MOC_DK = threading.Condition()


def cho_lama_moc(moc: int, han_s: float) -> int:
    """Ngủ tới khi số-đời LaMa VƯỢT `moc` hoặc hết `han_s` giây; trả số-đời hiện tại (người gọi tự so).

    KHÔNG mất tín hiệu: người chờ xét `_LAMA_MOC <= moc` KHI ĐANG CẦM `_MOC_DK`, còn `tang_lama_moc` tăng số
    rồi mới xin `_MOC_DK` để `notify_all` — nó không lấy được khoá ấy chừng nào người chờ chưa vào `wait()`
    (chính `wait()` nhả khoá). Số-đời tăng TRƯỚC khi người chờ xét thì vòng `while` thoát ngay, khỏi ngủ.
    `moc` phải là số-đời đọc TRƯỚC khi dựng khung đang treo (`render_preview` khai `lamaMoc` đúng như thế):
    đọc sau thì một worker về GIỮA lúc dựng đã tăng số rồi, người chờ ngủ hết hạn cho một việc đã xong."""
    han = time.monotonic() + max(0.0, float(han_s))
    with _MOC_DK:
        while _LAMA_MOC <= moc:
            con = han - time.monotonic()
            if con <= 0.0:
                break
            _MOC_DK.wait(con)
        return _LAMA_MOC


#: Gate «LẶNG-MỚI-TÍNH» của worker LaMa nền: chỉ nhấc job khi đã ≥ chừng này giây không có
#: lượt TRƯỢT memo nào (tức người dùng đã dừng kéo). VÌ SAO PHẢI CÓ (đo 09/08, kịch bản kéo
#: temperature khi wrinkle 4 thanh bật, demo_train_1 @1600): mỗi khung kéo đổi byte nguồn →
#: trượt memo → job LaMa mới THAY job cũ trong `want`; worker cầm job ngay và tính ~2 s CPU
#: SONG SONG với chuỗi render — mọi stage phình ~35–40% (color.apply 184→263 ms, khung
#: 470→610 ms) mà kết quả nào cũng lỗi thời ngay khi xong. Gate này để worker NGỦ suốt chuỗi
#: kéo và chỉ tính MỘT lần trên khung chót — đúng tinh thần «xếp job có NGHỈ».
#:
#: 1,5 s chứ không phải 300 ms như đề xuất ban đầu: nhịp trượt khi kéo = thời-gian-một-
#: khung (app dồn ô chờ), đo được 0,6–1,0 s/khung ở preset nặng + wrinkle — ngưỡng phải VƯỢT
#: nhịp đó mới gate được giữa hai khung (đã thử 1,0 s: khung chậm 0,93–1,0 s vẫn để worker
#: lọt giữa chuỗi kéo, p50 kịch bản (d) 931 ms thay vì ~500).
#: Giá phải trả: LaMa về muộn thêm ≤1,5 s sau khi buông tay — app vốn poll `lamaPending` mỗi
#: ~400 ms (`LAMA_POLL_MS`, trần đuổi 30 s) nên khung vá về vẫn tự thay êm, không ai phải mồi.
#: KHÔNG deadlock: lượt poll đi đường TRÚNG-đang-treo, không đóng dấu `doi_ts` (xem
#: `_TramLamaLop.doi_ts` — dấu này ở TRẠM, chung cho mọi phiên, từ PHA 3).
_LAMA_NEN_YEN_S = 1.5


def _lama_nen_worker() -> None:
    """
    Thân LUỒNG NỀN tính LaMa — sống chừng nào `want` còn job, hết việc tự chết (không luồng
    trực chờ vĩnh viễn; lượt treo sau đẻ luồng mới, giá một lần spawn ~µs so với job ~giây).

    KHÔNG cầm `reshape._GPU_LOCK` — LaMa là ORT thuần CPU, không đụng hàng Metal; điều phối
    với render kế tiếp chỉ cần khoá của Ô ĐÍCH (quyết định kiến trúc 09/08, ghi trong brief
    «engine stopped answering»). Kết quả chỉ được ghi khi `src`/`key` của ô đó còn NGUYÊN như
    lúc xếp job — mọi thứ khác đã đổi (kể cả PHIÊN ĐÃ CHẾT, từ PHA 3) thì bản tính xong bị
    vứt, và các ô LaMa lẻ vẫn nằm trong memo nội-dung của MaskCache nên lần tính lại sau gần
    như miễn phí.

    HAI KHOÁ, CẦM RỜI NHAU: `_TRAM.lock` để nhấc job, `cell.lock` để ghi kết quả — không bao
    giờ cầm chồng, nên chiều khoá ngược («ô rồi trạm») của `_lop_qua_memo` không gặp ai.

    Trước khi nhấc job phải qua gate `_LAMA_NEN_YEN_S`: còn lượt trượt memo mới hơn ngưỡng
    lặng thì NGỦ NGOÀI KHOÁ rồi hỏi lại — job nằm nguyên trong `want` (bản mới cùng khoá vẫn
    thay được như cũ), bất biến «một luồng nền/tiến trình» giữ nguyên vì luồng chưa chết.
    """
    tram = _TRAM
    while True:
        with tram.lock:
            if not tram.want:
                tram.worker = None
                return
            cho = _LAMA_NEN_YEN_S - (time.monotonic() - tram.doi_ts)
            if cho > 0.0:
                viec = None                       # đang giữa chuỗi kéo — chưa nhấc
            else:
                k0 = next(iter(tram.want))        # CŨ NHẤT trước — dict giữ thứ tự chèn
                viec = tram.want.pop(k0)
        if viec is None:
            time.sleep(min(cho, 0.25))            # ngủ NGOÀI khoá — render không bị bóp
            continue
        m, src_snap, key, freq, job = viec
        # KHÔNG có pre-check «src còn nguyên mới tính»: với ảnh nhiều mặt, src bị mặt render
        # SAU thay là chuyện MỖI khung — job mặt trước vẫn phải được tính để ô của nó vào
        # memo nội-dung MaskCache, rồi lượt render sau ghép lại qua thăm-dò `chi_memo`.
        # Job lỗi thời thật (byte đổi vì kéo thanh đứng trước) chỉ tốn một lượt tính mà
        # phần lớn ô trúng memo; bản mới nhất cùng khoá đã thay nó trong hàng đợi rồi.
        try:
            lama3 = _lama_chay(job)
        except Exception:
            lama3 = (None, None, None)            # «suy giảm, không sập» — khung giữ tần-số
        #: Worker vừa ghi bản CHUNG CUỘC vào đúng ô đang treo (pending → False) — xem khối số-đời dưới.
        da_chot = False
        with m.lock:
            if (m.src is src_snap and m.key == key and m.pending
                    and lama3 is not None):
                for a in lama3:
                    if isinstance(a, np.ndarray):
                        _khoa_doc(a)
                m.lop = freq[:7] + tuple(lama3)
                m.pending = False
                da_chot = True
        # UNIFY PHA 2: số-đời tăng SAU khi memo đã nằm yên (memo nội-dung do `_lama_chay`
        # ghi, bản ghi K=1 vừa cập nhật ở trên nếu còn khớp) — ô đệm khung pending bên
        # pipeline tự trượt ở lượt get kế. Tăng CẢ khi bản ghi K=1 bị mặt khác chiếm (ảnh
        # nhiều mặt): ô LaMa vẫn đã vào memo nội-dung, lượt dựng lại ghép được qua
        # `chi_memo`. KHÔNG tăng khi không có kết quả thật (lỗi model → (None,None,None)):
        # tăng suông là mỗi vòng poll lại làm trượt ô đệm một lần — vòng lặp vô tận.
        #
        # TRỪ KHI CHÍNH worker VỪA CHỐT Ô ĐANG TREO (`da_chot`, 19/09 — người sửa lane CORE). «Không có
        # patch» còn là một câu trả lời HỢP LỆ: mọi ô rớt nghiệm thu và vá dải không có gì qua cổng. Khi ấy
        # ô K=1 đã mang bản chung cuộc (pending=False), nhưng số-đời đứng yên ⇒ `/lama-wait` của app ngủ tới
        # hạn, ô đệm khung Geom/Portrait vẫn giữ bản PENDING cũ (cùng số-đời) nên lượt hỏi lại TRÚNG nó và
        # khai lại `lamaPending` — khung không bao giờ lắng. Dựng lại được: FFHQ 00293, chip Nữ + rãnh cười
        # 75, chốt màu exposure 0,35 → 0,1: 3/3 công thức (trước sửa) và cả bản 1 lẫn bản 2 (biên lai người
        # phản biện: 600 s) treo tới trần 30 s của app. Tăng ở đây KHÔNG sinh vòng lặp: lượt dựng lại đọc
        # cùng byte ⇒ trúng ô K=1 vừa chốt ⇒ pending=False, không xếp job mới. Cùng luật với worker của
        # `blemish` («khoá này được trả lời xong — kể cả trả lời "không có LaMa" — là phải tăng số-đời»):
        # hai trạm, một luật. Ô K=1 bị mặt/lượt khác chiếm (không `da_chot`) thì giữ luật cũ ở trên.
        if da_chot or (lama3 is not None and any(isinstance(a, np.ndarray) for a in lama3)):
            tang_lama_moc()


def _khoa_doc(a: np.ndarray) -> np.ndarray:
    a.setflags(write=False)
    return a


def _lop_key(face: Face, t: EngineTuning, active: tuple, lama: bool = True) -> tuple:
    """
    Khoá NGOÀI ảnh: tập vùng bật + hình học mặt + toàn bộ tuning. Amount KHÔNG vào.

    `lama` PHẢI vào khoá (08/08 đêm): tuple lop của bản draft không mang patch — trả nhầm nó
    cho khung đầy là mất LaMa im lặng; chiều ngược lại là draft cõng patch không ai dùng.
    """
    return (active, lama, face.pts.tobytes(), face.oval.tobytes(),
            face.eye_l.tobytes(), face.eye_r.tobytes(),
            tuple(sorted((k, v.tobytes()) for k, v in face.regions.items())),
            dataclasses.astuple(t))


def _bang_byte(a: np.ndarray | None, b: np.ndarray | None) -> bool:
    if a is None or b is None:
        return a is None and b is None
    return (a.shape == b.shape and a.dtype == b.dtype
            and bool((np.asarray(a).reshape(-1) == np.asarray(b).reshape(-1)).all()))


def _lop_tan_so(bgr: np.ndarray, face: Face, t: EngineTuning, mc, active: tuple,
                box: tuple[int, int, int, int], wsub: np.ndarray,
                hair: np.ndarray | None = None, lama: bool = True,
                defer_lama: bool = False, kiem_huy=None) -> tuple | None:
    """
    Cụm không-đọc-amount của `reduce`, NGUYÊN VĂN từng phép từ thân cũ (điều kiện trùng bit
    của memo — sửa một phép ở đây là phải đo lại từ đầu). Chỉ ĐỌC `bgr`, không ghi.
    Trả (ny0, ny1, nx0, nx1, soft0, mid0, lift0) theo toạ độ hộp làm việc; None khi hộp
    cần-tính rỗng.

    `hair` (07/08/2026): mask tóc con toàn khung của analyzer (`analysis.stray_hair`) —
    KHÔNG đọc amount nên thuộc cụm này, nhưng là MẢNG NGOÀI như `editable` nên phải vào
    khoá memo: `_lop_qua_memo` so nó từng byte y như so `editable`. Truyền None là chạy
    như cũ (đường test/mock).

    `defer_lama=True` (09/08/2026 — chữa «engine stopped answering»): đổi DẠNG TRẢ VỀ thành
    `(lop, job)` — `lop` là tuple 10 phần tử với ba ô LaMa = None (khung tần-số, nhanh như
    draft), `job` là nguyên liệu cho `_lama_chay` ở luồng nền (None nếu lượt này vốn không
    có ô LaMa nào — khi đó `lop` ĐÃ là bản chung cuộc). Chỉ `_lop_qua_memo` được truyền
    True; mọi caller khác giữ dạng cũ.
    """
    y0, y1, x0, x1 = box
    base = bgr if bgr.dtype == np.float32 else bgr.astype(np.float32)
    sub = base[y0:y1, x0:x1]

    # ── HỘP CẦN-TÍNH: cắt mọi phép có bán kính về vùng thật sự được đọc ─────────────────────
    # Hộp làm việc `_WORK_BOX` bao TRỌN 10 vùng slider (trán tới đáy cổ, v -1.05..3.45) vì nó
    # phải phục vụ mọi tổ hợp — nhưng một lần gọi cụ thể chỉ bật VÀI vùng, và mọi giá trị của
    # lần gọi đó chỉ được ĐỌC tại: (1) nơi `k > 0`, tức `wsub > 0`; (2) nơi lấy mẫu percentile,
    # tức `wregion > 0.5`. Cả hai đều nằm trong hợp giá đỡ `(wregion > 0) ∪ (wsub > 0)` — đo
    # BCPP_03062026 khổ đầy, preset thật 4 slider: 13.5 MP trên hộp làm việc 30.7 MP.
    #
    # Ngoài bbox của hợp đó, `k` bằng ĐÚNG 0.0 (`wsub` = 0 ⇒ `soft·0·c` = 0.0) nên dòng ghi
    # cuối rút gọn còn `clip(sub)` — cùng lập luận 0-pixel với `core.poly_mask` («ngoài hộp kết
    # quả chắc chắn = ảnh gốc») và hộp hàng rào của `reshape._fade_field`. Mỗi phép có bán kính
    # được tính trên bbox NỚI THÊM ĐÚNG BÁN KÍNH CỦA CHÍNH NÓ rồi chỉ lấy lát trong bbox: pixel
    # trong bbox cách mép mảnh cắt ít nhất một bán kính kernel nên không bao giờ nhìn thấy biên
    # replicate của mảnh; mép nào kẹp trúng mép hộp làm việc thì biên replicate của mảnh TRÙNG
    # biên cũ. Kết quả trùng bit theo cấu trúc — và đã đo: 0 pixel lệch trên cả khổ 1600 lẫn
    # khổ đầy (px_capture 17 ca + so trực tiếp 12 ca, 02/08/2026). Tốc độ cùng điều kiện tải,
    # min qua 3 lần, cache ridge lạnh: mặt 74% khung 31.1s → 18.2s (1.71×), mặt 27% khung
    # 3.35s → 2.22s (1.51×). Phần còn lại là hai dải Gaussian σ_lo/2σ_lo trên chính vùng cần —
    # G(2σ_lo) một mình ~15s ở 45 MP: OpenCV đã tự song song 10 nhân (đo: 1 nhân 28s), FFT thì
    # đổi bit, chia dải thì trả thêm lề chồng nhau — muốn nhanh hơn nữa phải đi GPU,
    # không phải của một đường 0-px nào còn sót ở đây.
    #
    # `wregion` (không nhân amount) quyết định bbox nên bbox BẤT BIẾN theo GIÁ TRỊ slider —
    # kéo thanh không làm hộp nhúc nhích, cache ridge sống trọn phiên kéo y như trước (và từ
    # 06/08 chính lớp memo này cũng sống trọn phiên nhờ đó). Support của `wsub` cũng bất biến
    # theo giá trị: `w_face = max(mask·amount)` có giá đỡ đúng bằng hợp giá đỡ mask các vùng
    # BẬT, kẹp `editable` là giao thêm giá đỡ editable — không đại lượng nào đọc biên độ.
    # Đổi lại, bbox phụ thuộc TẬP vùng đang bật: bật thêm một vùng mới là một lần tính lại
    # ridge (~100ms ở proxy) — cùng bậc với các mask khác phải dựng cho vùng mới, chấp nhận được.
    wregion = np.zeros(mc.shape, np.float32)
    for fld in active:
        for name in SLIDER_REGIONS[fld]:
            np.maximum(wregion, _region_source(mc, name), out=wregion)
    wregion = wregion[y0:y1, x0:x1]

    need = (wregion > 0.0) | (wsub > 0.0)
    rows = np.flatnonzero(need.any(1))
    cols = np.flatnonzero(need.any(0))
    if rows.size == 0 or cols.size == 0:
        return (None, None) if defer_lama else None
    ny0, ny1 = int(rows[0]), int(rows[-1]) + 1
    nx0, nx1 = int(cols[0]), int(cols[-1]) + 1
    hw, ww = sub.shape[:2]

    def _hop(margin: int) -> tuple[int, int, int, int]:
        """Hộp cần-tính nới thêm `margin` pixel, kẹp vào hộp làm việc."""
        return (max(0, ny0 - margin), min(hw, ny1 + margin),
                max(0, nx0 - margin), min(ww, nx1 + margin))

    def _lat(a: np.ndarray, hop: tuple[int, int, int, int]) -> np.ndarray:
        """Lát ĐÚNG hộp cần-tính từ một mảng đã tính trên `hop`."""
        a0, _, b0, _ = hop
        return a[ny0 - a0: ny1 - a0, nx0 - b0: nx1 - b0]

    def _blur_can(sigma: float) -> np.ndarray:
        """G(sigma) của `sub`, trả về ĐÚNG lát hộp cần-tính — lề đúng bán kính kernel."""
        hop = _hop(_ban_kinh_gauss(sigma))
        a0, a1, b0, b1 = hop
        return _lat(_gblur(sub[a0:a1, b0:b1], sigma), hop)

    # Chuỗi ridge→dilate→feather đọc lùi qua BA tầng bán kính, nên lề của nó là TỔNG ba bán
    # kính: feather + dilate + kernel Hessian lớn nhất (đúng công thức r của `_gauss_kernels`).
    scales = tuple(float(s) for s in t.wrinkle_scales) or (0.008,)
    sigma_min = float(t.wrinkle_sigma_min_px)
    rad = int(max(1, round(max(scales) * face.ipd * float(t.wrinkle_ridge_grow))))
    f_sig = max(scales) * face.ipd * float(t.wrinkle_ridge_feather)
    r_hess = int(max(1, round(3.0 * max(max(float(face.ipd) * float(s), sigma_min)
                                        for s in scales))))
    hop_soft = _hop(_ban_kinh_gauss(f_sig) + rad + r_hess)
    sa0, sa1, sb0, sb1 = hop_soft
    ridge = _ridge_cached(bgr, face, t, mc, (y0 + sa0, y0 + sa1, x0 + sb0, x0 + sb1))

    # Nới ridge ra hai mép rãnh (`wrinkle_ridge_grow`, bội số tầng Frangi lớn nhất). Chỉ kéo sáng
    # đúng đáy rãnh thì hai mép giữ nguyên độ tương phản cục bộ và sinh viền quầng — nhìn như nếp
    # nhăn được viền bút chì. Phải là DILATE chứ không phải blur: Frangi trả một bản đồ THƯA (đo
    # 1-2% diện tích da), làm mờ bản đồ thưa thì đỉnh sụt gần một bậc độ lớn — kéo hết cỡ mà nếp
    # chỉ mờ 12%. Dilate giữ nguyên đỉnh, chỉ mở vùng phủ. `wrinkle_ridge_feather` làm mềm biên
    # SAU khi nới và nhỏ hơn nó, để phần mềm hoá chỉ ăn vào phần vừa nới thêm, không ăn vào đỉnh.
    grown = cv2.dilate(ridge, cv2.getStructuringElement(
        cv2.MORPH_ELLIPSE, (2 * rad + 1, 2 * rad + 1)))
    soft0 = _lat(np.clip(_gblur(grown, f_sig), 0.0, 1.0), hop_soft)

    # ── TÓC CON KHÔNG BAO GIỜ LÀ NẾP (W1a, 07/08/2026) ─────────────────────────────────────
    # `analysis.stray_hair` đã được analyzer tính sẵn mỗi mặt nhưng trước đây pipeline chỉ
    # truyền `editable` — với Frangi, sợi tóc con là "đường tối thuôn dài" hoàn hảo nên nó
    # vừa NHẬN lực (tóc bị làm nhạt) vừa ĐỊNH THANG p95 cho vùng (nếp thật bị dìm tương đối,
    # đo Henry-Winkler: ridge nền râu/tóc nuốt thang, rãnh thật chỉ còn k nhỏ). Nhân (1−tóc)
    # vào soft0 TRƯỚC chuẩn hoá vùng chữa cả hai bệnh một lúc. Tóc được nới bằng ĐÚNG chuỗi
    # dilate+feather của ridge: vệt ridge do sợi tóc sinh ra đã bị grown/feather trải rộng
    # đúng chừng đó — trừ mảnh hơn là chừa lại quầng mờ quanh sợi.
    if hair is not None:
        hop_h = _hop(_ban_kinh_gauss(f_sig) + rad)
        ha0, ha1, hb0, hb1 = hop_h
        hs = np.ascontiguousarray(
            np.asarray(hair, np.float32)[y0 + ha0:y0 + ha1, x0 + hb0:x0 + hb1])
        hs = cv2.dilate(hs, cv2.getStructuringElement(
            cv2.MORPH_ELLIPSE, (2 * rad + 1, 2 * rad + 1)))
        soft0 = soft0 * (1.0 - _lat(np.clip(_gblur(hs, f_sig), 0.0, 1.0), hop_h))

    # ── DẢI CẤM VIỀN MẶT (W1b, 07/08/2026) ─────────────────────────────────────────────────
    # Viền da thật (contour lớp 2) là "đường tối thuôn dài" mạnh với Frangi nhưng không phải
    # nếp — ridge dọc viền vừa ăn lực oan vừa định thang vùng má/trán sát mép. Dựng dải cấm
    # rộng ~0.05·IPD dọc polyline `reshape._face_boundary_polyline` (memo chung khoá
    # "reshape:estimated_contour" — cả phiên trả tiền model một lần); với vùng neck thì đoạn
    # dưới của CHÍNH polyline này là ranh hàm-cổ, một dải phục vụ cả hai. Polyline là hàm
    # tất định của (ảnh gốc trong mc, face) nên không cần vào khoá memo riêng: đổi ảnh là
    # memo lớp trượt bằng so-byte `src`, đổi mặt là `_lop_key` đổi. Thiếu model thì lùi về
    # oval giải phẫu — thô hơn nhưng vẫn cấm đúng hành lang viền.
    from . import reshape as _rs
    bnd = _rs._face_boundary_polyline(face, mc)
    if bnd is None:
        bnd = np.asarray(face.oval, np.float32)
    if bnd is not None and len(bnd) >= 3:
        th_b = max(3, int(round(0.05 * face.ipd)))
        f_b = max(1.0, 0.02 * face.ipd)
        hop_b = _hop(th_b // 2 + 1 + _ban_kinh_gauss(f_b))
        ba0, ba1, bb0, bb1 = hop_b
        gb = np.zeros((ba1 - ba0, bb1 - bb0), np.float32)
        poly = np.round(np.asarray(bnd, np.float32)
                        - np.array([x0 + bb0, y0 + ba0], np.float32)).astype(np.int32)
        cv2.polylines(gb, [poly], True, 1.0, th_b)
        soft0 = soft0 * (1.0 - _lat(np.clip(_gblur(gb, f_b), 0.0, 1.0), hop_b))

    # Biên cao tần của dải trung lấy theo `_BAND_HI_SIGMA_IPD` (0.008·IPD — đúng định nghĩa
    # texture của gate corpus), KHÔNG theo min(scales)·IPD nữa: tầng Frangi nhỏ nhất chỉ là
    # thang DÒ, không phải ranh giới "đâu là kết cấu phải giữ" — xem chú thích hằng số.
    #
    # G(σ_lo) TÍNH MỘT LẦN: bản cũ gọi `_gblur(sub, sigma_lo)` hai lần y hệt nhau — một cho
    # `mid`, một cho `lift` — và ở khổ đầy mặt lớn mỗi lần là ~4.5s. Cùng hàm, cùng đầu vào,
    # cùng tham số thì cùng bit; giữ `gl0` lại là phép khử trùng lặp thuần tuý.
    sigma_hi = max(max(min(scales), _BAND_HI_SIGMA_IPD) * face.ipd,
                   float(t.wrinkle_sigma_min_px))
    # Biên TRÊN của dải trung = `wrinkle_band_lo` × tầng Frangi lớn nhất: một rãnh sigma s trải
    # năng lượng tới cỡ 3-4s, cắt ở 4 lần thì toàn bộ nếp nằm trong dải trung, còn mảng loang và
    # bóng đổ rơi xuống dải thấp.
    sigma_lo = max(scales) * face.ipd * float(t.wrinkle_band_lo)
    gl0 = _blur_can(sigma_lo)
    mid0 = _blur_can(sigma_hi) - gl0

    # CHUẨN HOÁ RIDGE THEO VÙNG ĐANG XỬ LÝ — vì sao nhóm Wrinkle "quá yếu" hoá ra không nằm
    # ở gamma: ‖H‖ của nếp mềm (p95 0.013–0.032 trên demo_train_27) nhỏ hơn của lông mày/mi
    # hàng chục lần, nên trên thang TOÀN MẶT ridge của nếp chỉ đạt 0.008 và k p95 = 0.062 —
    # kéo 100 nhích 1.8/255. Gamma thích ứng toàn cục cũng không cứu (đã thử: thang vẫn bị
    # cấu trúc mạnh nhất thống trị). Cái đúng: TRONG vùng người dùng trỏ ("Smile Lines"),
    # phần giống-nếp nhất của vùng đó phải nhận đủ lực — chia cho p95 của chính vùng.
    # Sàn 0.02 giữ an toàn: vùng không có nếp thật (p95 dưới sàn nhiễu) thì KHÔNG khuếch đại
    # — yếu ở đó là đúng, không phải lỗi.
    # Cổng độ sâu chạy TRƯỚC chuẩn hoá vùng — để mi/liner không những không bị xử lý mà còn
    # không được phép ĐỊNH THANG cho vùng (nếu không, ref p95 lấy từ chính mi và nếp thật lại
    # bị dìm tương đối như cũ).
    hop_depth = _hop(_ban_kinh_gauss(_DEPTH_SIGMA_K * face.ipd))
    da0, da1, db0, db1 = hop_depth
    gray_sub = cv2.cvtColor(np.ascontiguousarray(sub[da0:da1, db0:db1]), cv2.COLOR_BGR2GRAY)
    # ĐÃ THỬ VÀ BỎ (27/08/2026, mũi E) — ĐỪNG đổi lời gọi này sang `_gblur` kim-tự-tháp dù
    # nó là Gaussian σ-lớn cuối cùng còn đi thẳng cv2 trong file (σ = 0.06·IPD = 102 trên
    # 5091×4634 = 580 ms ở mặt lớn 45 MP, node lãi 12,6×). Thước A-1 trên FILE xuất bác:
    # `depth` đứng TRƯỚC ba chỗ khuếch đại (§A-1 of `docs/BAY-RETOUCH.md`: the A-1 ruler changed) —
    # cổng smoothstep dg, NGƯỠNG CỨNG hạt giống LaMa (`_LAMA_DEPTH_THR`), rồi p95 chuẩn hoá
    # vùng — nên lề node 0,08/255 nở thành **max|Δ| = 8/255, cụm ≥1u8 lớn nhất 2 029 px**
    # (BCPP_03062026 preset 4 thanh @100; mặt nhỏ BCPP_09072026: 5/255, cụm 269 px). So
    # tiền lệ _gblur 23/08 được duyệt ở 2/255 · cụm 1–2 px thì đây khác hẳn một bậc — quá
    # ngưỡng 1/255 của luật thi công, không mang đi xin chữ ký.
    depth = _lat(cv2.GaussianBlur(gray_sub, (0, 0), _DEPTH_SIGMA_K * face.ipd,
                                  borderType=cv2.BORDER_REPLICATE), hop_depth) \
        - _lat(gray_sub, hop_depth)
    dg = np.clip((_DEPTH_ZERO - depth) / (_DEPTH_ZERO - _DEPTH_KEEP), 0.0, 1.0)
    dg = dg * dg * (3.0 - 2.0 * dg)
    # CỔNG ĐỘ SÂU CHỈ CÒN Ở VÙNG CÓ MỰC (W1c, 07/08/2026). Cổng 0.22/0.34 sinh ra để chặn
    # MI/EYELINER (vệt mực đen quanh mắt) — nhưng áp TOÀN HỘP thì nó chặn luôn rãnh DA sâu
    # của người già: rãnh thật tối hơn 0.34 bị đưa lực về 0, "nếp càng sâu càng bị bỏ qua"
    # (đo Henry-Winkler: perioral-zone 40% pixel ridge dưới nửa lực, gate_mean 0.626 — đúng
    # chỗ nếp sâu nhất mặt). Mực chỉ có ở quanh mắt (mi/liner) và hốc mũi (bóng lỗ mũi đen
    # kịt) — giới hạn cổng vào crowsfeet + nose bằng trọng số vùng mềm: trong vùng đó cổng
    # giữ NGUYÊN phép hiệu chỉnh mi/liner cũ, ngoài vùng (trán/má/rãnh cười/marionette/
    # perioral/glabella/neck — các slider DA) lực đi qua đủ. Vùng cổng dùng `_vung_no` cùng
    # nguồn với trọng số slider (B1): vùng mắt nở tới đâu thì cổng chặn mi/liner theo tới đó
    # — nở mask mà giữ cổng cũ là phần nở quanh mí nhận lực không rào.
    gz = np.zeros(mc.shape, np.float32)
    for _gname in ("crowsfeet_l", "crowsfeet_r", "nose"):
        np.maximum(gz, _vung_no(mc, _gname), out=gz)
    gz = gz[y0 + ny0:y0 + ny1, x0 + nx0:x0 + nx1]
    # BÃO HOÀ SỚM vành cổng (phản biện 08/08 — CM-1): mi/mascara nằm ở DẢI FEATHER của mask
    # vùng, gz≈0.5 tại đó nghĩa là một nửa cổng bị rò. Trước B2 lực tổng nhỏ nên 25% rò vô
    # hình; sau retune (trần 0.95 + gamma dò + chuẩn hoá) rò thành lem mi thấy mắt trên mặt
    # có mascara — đo demo_train_27 eye_100: pixel-mực đổi mean 28.6/255 (HEAD cũ 7.1).
    # clip(gz/0.3): mọi màng vùng ≥0.3 thành cổng ĐẦY — mi ở mép vẫn được rào trọn, còn rãnh
    # DA thật ngoài vùng (gz=0) không suy suyển. Đo lại d27 sau vá: pixel-mực đổi 0.0/255
    # TUYỆT ĐỐI (kín hơn cả HEAD cũ 7.1 — mask cũ có feather nên vẫn rò nhẹ); Henry eye_100
    # att_zone 0.483 không tụt (trước vá 0.481, đích 0.417).
    gz = np.clip(gz * (1.0 / 0.3), 0.0, 1.0)
    soft0 = soft0 * (1.0 - gz * (1.0 - dg))

    # Chuẩn hoá theo VÙNG BẬT (không nhân amount — mask phải ổn định cho cache LaMa).
    # `wregion` dựng ở ĐẦU HÀM (nó còn nhiệm vụ thứ hai: định hộp cần-tính); mọi pixel có
    # `wregion > 0.5` nằm trong hộp cần-tính theo định nghĩa của hộp, nên lấy mẫu trên lát
    # `soft0` cho đúng TẬP giá trị như bản cũ lấy trên cả hộp làm việc — percentile không
    # phụ thuộc thứ tự phần tử.
    wregion0 = wregion[ny0:ny1, nx0:nx1]
    band = soft0[wregion0 > 0.5]
    ref = float(np.percentile(band, 95)) if band.size else 0.0
    # TRỪ NỀN MẬT ĐỘ trước khi chia thang — chống ảnh lowlight-da-sẫm closeup. Trên bản đồ
    # ridge THƯA (ảnh thường), p50 của soft trong vùng bật ≈ 0 (đo demo_train_1: 4.4e-5) nên
    # phép trừ là no-op tuyệt đối (đo: Δkeep +4.8e-6). Trên ffhq_03807, nhiễu lowlight + vi
    # cấu trúc da sẫm bị Frangi phân giải thành ridge DÀY ĐẶC (p50 soft = 0.023, ~530× ảnh
    # thường) — chia p95 giữ nguyên mật độ tương đối và k phủ >1/4 diện tích vùng. p50 là
    # đại lượng bất biến ánh sáng/IPD vì lấy từ chính phân bố ridge của vùng: trừ nó đi là
    # loại thành phần nền dày đặc, giữ đỉnh nếp thật ở đầu phân bố.
    floor = float(np.percentile(band, 50)) if band.size else 0.0
    if ref >= 0.02:
        soft0 = np.clip((soft0 - floor) / max(ref - floor, 1e-6), 0.0, 1.0)
        # Đường cong lõm kéo NẾP GIỮA THANG lên — xem `_CONG_SOFT`. Chỉ trong nhánh đã
        # chuẩn hoá: vùng không có nếp thật (ref < 0.02) giữ nguyên soft thô, không khuếch đại.
        soft0 = np.power(soft0, _CONG_SOFT, dtype=np.float32)

    # Nâng đáy rãnh ở dải bóng (σ_lo..2σ_lo) — xem _LIFT_SIGMA_K. `maximum(…, 0)` là chốt
    # một chiều: chỉ kéo chỗ TỐI hơn lân cận lên, highlight và khối mặt không bị đụng.
    # `gl0` dùng lại từ `mid0` — xem ghi chú khử-trùng-lặp ở trên.
    lift0 = np.maximum(_blur_can(sigma_lo * _LIFT_SIGMA_K) - gl0, 0.0)

    # Ô LaMa cho rãnh sâu — vẫn KHÔNG đọc amount (mask dựng từ soft0/depth/vùng bật), nên
    # thuộc cụm Q và sống trong memo: kéo slider sau chỉ blend, không chạy model.
    #
    # `lama=False` = TẦNG NHÁP LÚC KÉO (đo 08/08 phiên nhap600): kéo thanh MÀU đổi byte ảnh
    # từng khung → memo cụm Q trượt → ô LaMa dựng lại MỖI KHUNG (~1,9 s/khung @600/900) cho
    # một patch mà đuôi blend thường bỏ (amount ≤ 50 ⇒ r = 0), và hạt giống theo thang còn
    # cho ô LỆCH TẦNG (đậu ở 600/900, không tồn tại ở 1600). Tầng nháp vốn được phép lệch
    # pixel so tầng đầy — đó là hợp đồng của nó; đường XUẤT và preview 1600 luôn lama=True
    # nên trùng bit như cũ. Cổng đặt Ở ĐÂY chứ không theo amount: cổng-theo-amount là khoá
    # memo phải mang amount và kéo thanh wrinkle là trượt liên hồi — phản mục đích cụm Q.
    if lama:
        if defer_lama:
            # B «LaMa BẤT-ĐỒNG-BỘ» (09/08): trả NGAY khung tần-số + job cho luồng nền.
            # `_lama_mask` (nửa rẻ, không chạm model) vẫn chạy TẠI ĐÂY, trong request —
            # nhờ vậy ảnh không có rãnh sâu đạt ngưỡng trả job=None và KHÔNG pending oan,
            # app khỏi poll một khung sẽ không bao giờ đổi.
            job = _lama_mask(sub, face, t, mc, active, y0, x0, ny0, ny1, nx0, nx1,
                             soft0, depth, sigma_hi, mid0, lift0)
            return (ny0, ny1, nx0, nx1, soft0, mid0, lift0, None, None, None), job
        lama_patch, lama_w, lama_wl = _lama_lop(sub, face, t, mc, active, y0, x0,
                                                ny0, ny1, nx0, nx1, soft0, depth,
                                                sigma_hi, mid0, lift0, kiem_huy=kiem_huy)
    else:
        lama_patch, lama_w, lama_wl = None, None, None

    lop = (ny0, ny1, nx0, nx1, soft0, mid0, lift0, lama_patch, lama_w, lama_wl)
    return (lop, None) if defer_lama else lop


def _lama_lop(sub: np.ndarray, face: Face, t: EngineTuning, mc, active: tuple,
              y0: int, x0: int, ny0: int, ny1: int, nx0: int, nx1: int,
              soft0: np.ndarray, depth: np.ndarray, sigma_hi: float,
              mid0: np.ndarray, lift0: np.ndarray, kiem_huy=None,
              ) -> tuple[np.ndarray, np.ndarray, np.ndarray] | tuple[None, None, None]:
    """
    Dựng các Ô LaMa cho RÃNH SÂU trong hộp cần-tính. Trả (patch, w, wl) cùng khổ hộp
    cần-tính (patch float32 BGR đã GIỮ-DẢI-CAO; w float32 0..1 mềm; wl = trọng số VÙNG
    per-pixel sàn 0.2 — đuôi đọc-amount chia wsub cho nó để ra «amount thật» của pixel,
    không bị feather mask vùng bóp ramp) — hoặc (None, None, None) khi: không vùng da nào
    bật / model thiếu / không có rãnh đạt ngưỡng / BẤT KỲ lỗi nào. Người gọi khi nhận None
    phải đi đường tần-số nguyên vẹn — hợp đồng «suy giảm, không sập» y hệt nhánh LaMa của
    blemish.

    KHÔNG đọc amount: đầu vào chỉ có (ảnh vào tầng, face, tuning, tập vùng bật, soft0/depth
    đã dựng trong cụm Q) — đúng hợp đồng memo `_LopMemo`/`_lop_key`. Từng ô memo thêm trong
    MaskCache theo HASH nội dung (ảnh ô + mask ô, khuôn `blemish._lama_patch`) nên đổi tập
    vùng bật hay tắt lớp Q vẫn không trả tiền model lần hai cho cùng một ô.

    TỪ 09/08/2026 hàm này chỉ còn là vỏ ĐỒNG BỘ ghép hai nửa — `_lama_mask` (dựng mask +
    hàng ô, rẻ, KHÔNG chạm model) và `_lama_chay` (vòng vá + nghiệm thu, đắt). Chỗ cắt là
    để đường preview nét treo nửa đắt sang luồng nền (`_lop_qua_memo` với `lama_nen=True`)
    mà đường XUẤT/tile vẫn đi nguyên một mạch — CÙNG hai hàm, cùng thứ tự từng phép, nên
    hai đường trùng bit theo cấu trúc chứ không phải theo lời hứa.
    """
    job = _lama_mask(sub, face, t, mc, active, y0, x0, ny0, ny1, nx0, nx1,
                     soft0, depth, sigma_hi, mid0, lift0)
    if job is None:
        return None, None, None
    return _lama_chay(job, kiem_huy=kiem_huy)


def _lama_mask(sub: np.ndarray, face: Face, t: EngineTuning, mc, active: tuple,
               y0: int, x0: int, ny0: int, ny1: int, nx0: int, nx1: int,
               soft0: np.ndarray, depth: np.ndarray, sigma_hi: float,
               mid0: np.ndarray, lift0: np.ndarray) -> dict | None:
    """
    NỬA RẺ của đường LaMa: mọi thứ TRƯỚC lượt model đầu tiên — dải cấm giải phẫu, hạt giống,
    hysteresis, chia component thành hàng ô. Trả `job` (dict TỰ ĐỦ cho `_lama_chay`) hoặc
    None khi không có gì đáng vá / model thiếu / lỗi bất kỳ (hợp đồng «suy giảm, không sập»).

    `job` TỰ ĐỦ là điều kiện để nửa đắt chạy được ở luồng nền mà không cầm chung trạng thái
    phiên: `base`/`sim`/`depth`/`clamp`… đều là BẢN SAO hoặc mảng cục bộ dựng ngay tại đây,
    KHÔNG phải view vào `bgr` của lượt render — render kế tiếp có ghi gì lên khung cũng không
    với tay được vào job đã chụp. Ngoại lệ DUY NHẤT là `memo` (bound method `mc._memo`) — cố
    ý, để ô vá ở nền rơi đúng vào cache nội-dung của phiên và lượt XUẤT sau đó trúng lại;
    dict ghi kiểu `d[k] = v` dưới GIL nên tệ nhất là hai luồng cùng tính một ô (phí, không
    hỏng — cùng lập luận với chính `MaskCache._memo`).
    """
    # VÙNG MẮT KHÔNG ĐI ĐƯỜNG LaMa — giữ nguyên phán quyết LAMA_SAFE cũ (30/07/2026, người
    # dùng zoom cận: mask quanh mắt bắt đuôi liner + mi + bóng mí, da LaMa đè lên makeup
    # thành mảng kem). Crowsfeet ở lại đường tần-số.
    safe = tuple(f for f in active if f not in _LAMA_CAM_THANH)
    if not safe:
        return None
    from . import inpaint_lama
    # THIẾU MODEL KHÔNG CÒN LÀ CỬA ĐÓNG (18/09, phản biện): nửa rẻ này nay còn dựng mask cho
    # VÁ DẢI — nhánh KHÔNG dùng model. Trả None ở đây là buộc một đường model-free phải xin
    # phép model: bản cài thiếu ONNX xuất ra ảnh khác bản có ONNX ở chỗ chẳng liên quan đến
    # ONNX. Cờ thay cho cổng: hết model thì `comps` rỗng ⇒ `_lama_chay` không gọi model lượt
    # nào, chỉ còn vá dải.
    co_lama = bool(inpaint_lama.available())
    try:
        ipd = float(face.ipd)

        # Vùng DA đang bật (mask đã nở B1, cùng nguồn với trọng số slider) → lát cần-tính.
        wl = np.zeros(mc.shape, np.float32)
        for fld in safe:
            for name in SLIDER_REGIONS[fld]:
                np.maximum(wl, _region_source(mc, name), out=wl)
        wl = wl[y0 + ny0:y0 + ny1, x0 + nx0:x0 + nx1]

        # DẢI CẤM GIẢI PHẪU — chép nguyên logic khối treo cũ, dời sang toạ độ hộp cần-tính.
        # Với Frangi, viền cánh mũi/viền môi/mí là «đường tối» mạnh nhất nên luôn lọt mask
        # nếp; LaMa vá lên ranh là viền kem đè biên (đo demo_train_27). Mắt+mày mỗi bên một
        # BAO LỒI kín — nếp mí đôi nằm GIỮA hai bộ phận, hai dải polyline rời không phủ được.
        from . import keyframe as _kf
        pts = face.pts.astype(np.int32)
        xo, yo = x0 + nx0, y0 + ny0
        guard = np.zeros(soft0.shape, np.float32)
        for eg, bg in (("eye_left", "brow_left"), ("eye_right", "brow_right")):
            ids = [i for parts in (_kf.SKELETON[eg], _kf.SKELETON[bg])
                   for seg, _c in parts for i in seg]
            poly = np.array([[pts[i][0] - xo, pts[i][1] - yo] for i in ids], np.int32)
            cv2.fillConvexPoly(guard, cv2.convexHull(poly), 1.0)
        rg_eye = max(2, int(round(0.035 * ipd)))
        # Ba lượt nở bên dưới dùng `core.dilate_ellipse` (trùng bit kernel ellipse, O(N)):
        # guard/g1/veto đều là mask 0/1 nên «max trong đĩa» = «có hạt trong đĩa». Ở ảnh cận
        # mặt (IPD 2,3k → r 80–160) cv2.dilate ăn 16,7 s/ảnh cho 5 lời gọi (đo 22/08).
        guard = dilate_ellipse(guard, rg_eye).astype(np.float32)
        # Dải cấm MẮT+MÀY riêng (bản sao trước khi gộp môi/mũi vào `guard` tại chỗ) — tầng hai
        # của vá dải cần nó để giữ khoảng cách với hốc mắt, xem `_dao_tang_hai`.
        mat = guard > 0.5
        # Bán kính MÔI 0.055 → 0.04 (08/08): số 0.055 hiệu chỉnh thời backend LaMa còn nhân
        # 255 sai thang (mọi số đo nhánh cũ là đo trên backend hỏng — xem docstring
        # inpaint_lama). Rãnh marionette sâu nhất của mặt già BẮT ĐẦU từ khoé miệng (đo
        # Henry: 2/3 đỉnh zone nằm trong vành 0.055 mà guard=1.0 nên không ô nào mọc được);
        # nay đã có nghiệm thu lõi+vành từng ô nên vành cấm chỉ cần che đúng viền môi thật.
        for grp, rk in (("lips", 0.04), ("nose", 0.07)):
            g1 = np.zeros(soft0.shape, np.float32)
            for ids, closed in _kf.SKELETON[grp]:
                poly = np.array([[pts[i][0] - xo, pts[i][1] - yo] for i in ids], np.int32)
                cv2.polylines(g1, [poly], bool(closed), 1.0, 1)
            rg = max(2, int(round(rk * ipd)))
            g1 = dilate_ellipse(g1, rg).astype(np.float32)
            np.maximum(guard, g1, out=guard)

        # RÃNH SÂU = soft0 đỉnh ∧ depth cao, trong vùng da bật, ngoài dải cấm. soft0 ở đây
        # ĐÃ TRỪ tóc con + dải cấm viền mặt + cổng mi/liner (các phép trước trong cụm Q) —
        # tức mọi bộ lọc «không phải nếp» của đường tần-số cũng bảo vệ mask LaMa.
        #
        # DA ĐÒI-LẠI-TỪ-CHÂN-TÓC KHÔNG ĐƯỢC GIEO Ô (08/08 đêm): reclaim của masks mở vùng
        # lên mép tóc — hạt giống mọc ở đó sinh ô mà nghiệm thu LOẠI 100% (đo 1600 preset
        # wrinkle 40×4: 2 ô «RỚT» dựng lại MỖI khung kéo màu, ~4,2s/khung đổ sông — segment
        # gọi mấy sợi lơ thơ đó là «da» nên lớp hair không phân xử được; chỉ CHÍNH delta của
        # reclaim biết ranh giới). Trừ delta (dilate 0.02·IPD) KHỎI RIÊNG HẠT GIỐNG — lực
        # tần-số trên vùng đòi lại không suy suyển (đó là mục đích của reclaim). Delta None
        # (reclaim không chạy / mask kiểu cũ) thì hành vi như cũ.
        cho_phep = (wl > 0.5) & (guard < 0.5)
        cand = (soft0 >= _LAMA_SOFT_THR) & (depth >= _LAMA_DEPTH_THR) & cho_phep
        # Hạt giống TẦNG HAI của vá dải (xem khối `_VA_DEPTH_SEED`) — cùng soft0, cùng vùng,
        # cùng veto chân tóc; chỉ khác sàn độ sâu. `cand ⊆ cand2` theo cấu tạo.
        cand2 = (soft0 >= _LAMA_SOFT_THR) & (depth >= _VA_DEPTH_SEED) & cho_phep
        veto = None
        delta_ct = getattr(mc, "hairline_delta", None)
        if delta_ct is not None:
            hh, ww = soft0.shape
            lat = np.asarray(delta_ct, np.float32)[yo:yo + hh, xo:xo + ww]
            if lat.shape == soft0.shape:
                rh = max(2, int(round(0.02 * ipd)))
                veto = dilate_ellipse(lat > 0.05, rh)
                cand &= ~veto
                cand2 &= ~veto
        # Cửa thoát xét HẠT TẦNG HAI (19/09): mặt chỉ có rãnh độ sâu vừa, không rãnh nào chạm
        # 0,10, vẫn phải tới được vá dải — trước đây cửa này đóng theo hạt LaMa, tức tầng hai
        # sẽ chỉ sống khi TÌNH CỜ mặt có thêm một rãnh sâu ở đâu đó (ràng buộc ẩn). Thiếu hạt
        # LaMa thì hysteresis bên dưới ra `grown` rỗng ⇒ `comps` rỗng ⇒ không lượt model nào.
        if not bool(cand2.any()):
            return None

        # MỞ RỘNG HYSTERESIS: hạt giống mạnh → nuốt cả ĐUÔI NÔNG liền khối của cùng rãnh
        # (ngưỡng yếu). Mask đứt khúc là mồi cho model vẽ lại nét — xem `_LAMA_SOFT_WEAK`.
        # Cầu 3px (dilate hạt trước khi giao component yếu) nối các khe do cổng/tóc cắt vụn.
        weak = ((soft0 >= _LAMA_SOFT_WEAK) & (depth >= _LAMA_DEPTH_WEAK)
                & (wl > 0.5) & (guard < 0.5))
        n_w, lbl_w = cv2.connectedComponents(weak.astype(np.uint8), 8)
        seed_d = cv2.dilate(cand.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
        hit = np.unique(lbl_w[(lbl_w > 0) & seed_d])
        grown = np.isin(lbl_w, hit) & weak

        # MỖI Ô = MỘT COMPONENT RÃNH TRỌN VẸN — bài học đo được (xem `_LAMA_CELL_K`): mask
        # phủ nửa rãnh là LaMa vẽ nối nét từ hai đầu còn lộ. Component phải thuôn dài
        # ≥ `_LAMA_MIN_SPAN_K`·IPD (đốm nhỏ vá thiếu ngữ cảnh trả màu lạ); quá trần
        # `_LAMA_CELL_K` thì CẮT quanh điểm sâu nhất của chính nó — ưu tiên rãnh sâu nhất.
        n_cc, lbl, stats, _c = cv2.connectedComponentsWithStats(
            grown.astype(np.uint8), 8)

        # ── TẦNG HAI (chỉ cho VÁ DẢI) — xem khối `_VA_DEPTH_SEED` ─────────────────────────────
        # Đảo được dán vào CHÍNH ảnh nhãn `lbl` với nhãn ≥ `n_cc` và hàng `stats` nối đuôi:
        # vòng ô LaMa chỉ duyệt nhãn 1..n_cc−1 (vòng `comps` dưới đây) nên KHÔNG BAO GIỜ thấy
        # đảo; `_va_dai` duyệt mọi nhãn nên thấy cả hai tầng qua đúng một bộ cổng.
        # Đảo tầng hai bị bỏ nguyên khối nếu chạm: hành lang chân tóc (`veto`) HOẶC vành MẮT —
        # dải cấm mắt+mày nở thêm đúng lề của chính nó (`rg_eye`). Xem `_dao_tang_hai`.
        cam_dao = dilate_ellipse(mat, rg_eye)
        if veto is not None:
            cam_dao = cam_dao | veto
        dao = _dao_tang_hai(soft0, depth, cho_phep, cand2, grown, cam_dao)
        if dao is not None:
            _n_d, lbl_d, st_d, _c_d = cv2.connectedComponentsWithStats(dao.astype(np.uint8), 8)
            lbl[dao] = lbl_d[dao] + (n_cc - 1)
            stats = np.vstack([stats, st_d[1:]])
        min_span = _LAMA_MIN_SPAN_K * ipd
        cell_max = int(round(_LAMA_CELL_K * ipd))
        score_map = (soft0 * depth).astype(np.float32)
        comps: list[tuple[float, int]] = []
        if co_lama:
            for ci in range(1, n_cc):
                if max(int(stats[ci, 2]), int(stats[ci, 3])) < min_span:
                    continue
                sel = lbl == ci
                comps.append((float(score_map[sel].sum()), ci))
            comps.sort(reverse=True)              # sâu nhất trước — trần cắn thì nó thắng
        # `comps` RỖNG KHÔNG CÒN LÀ ĐƯỜNG CỤT (18/09, phản biện): trước đây «không mảnh nào
        # đạt `_LAMA_MIN_SPAN_K`·IPD» trả None, tức đúng ca mà vá dải sinh ra để chữa —
        # marionette có mọi mảnh trong zone dài 1–33 px, `_VA_MIN_SPAN_K` là 0,02 chứ không
        # phải 0,10 — lại là ca duy nhất KHÔNG bao giờ chạy tới nó. Nay job vẫn trả về; nếu
        # vá dải cũng không có gì qua cổng thì `_lama_chay` trả (None, None, None) như cũ.
        # Đường treo không phải sửa: lượt thăm-dò `chi_memo` chạy 0 ô nên trả bộ ba NGAY,
        # `_lop_qua_memo` thấy `tham is not None` ⇒ ghép trọn trong request, không pending.

        hgt, wdt = grown.shape
        # Chỉ mang BÁN KÍNH sang job, không mang kernel: nửa đắt nở ô bằng `dilate_ellipse`
        # (trùng bit kernel ellipse — xem chỗ dùng trong `_lama_chay`), không cần SE cv2 nữa.
        rg_c = max(2, int(round(_LAMA_GROW_K * ipd)))
        clamp = ((wl > 0.5) & (guard < 0.5)).astype(np.float32)
        area_cap = _LAMA_AREA_K * ipd * ipd

        # ẢNH NỀN CỦA VÒNG VÁ — `ascontiguousarray` trên lát là BẢN SAO, không phải view:
        # điều kiện «job tự đủ» của docstring, luồng nền không được với vào khung của lượt
        # render đã trôi qua.
        base = np.ascontiguousarray(sub[ny0:ny1, nx0:nx1], dtype=np.float32)
        # ĐƯỜNG TẦN-SỐ MÔ PHỎNG MỨC 100 — chuẩn nghiệm thu ô (xem `_LAMA_ACCEPT`). Đúng
        # công thức đuôi reduce với k = soft0·max_reduce (wsub=1): tất định trong cụm Q.
        # Tính Ở NỬA RẺ để job khỏi cầm soft0/mid0/lift0 — ba mảng sắp bị memo khoá chỉ-đọc.
        k_sim = (soft0 * float(t.wrinkle_max_reduce))[..., None]
        sim = np.clip(base - mid0 * k_sim + lift0 * k_sim, 0.0, 1.0)
        return {
            "base": base, "sim": sim, "depth": depth.copy(), "sigma_hi": float(sigma_hi),
            "comps": comps, "lbl": lbl, "stats": stats, "score_map": score_map,
            "cell_max": cell_max, "rg_c": rg_c, "clamp": clamp, "area_cap": area_cap,
            "hgt": hgt, "wdt": wdt, "ipd": ipd, "t": t,
            "memo": getattr(mc, "_memo", None),
            # Dict cache TRẦN của MaskCache — cho thăm-dò `chi_memo` của `_lama_chay` đọc
            # «ô này ĐÃ vá chưa» mà không kích một lượt model. Cùng object với `memo` ở
            # trên, chỉ khác quyền: memo được tính-khi-thiếu, cache chỉ được nhìn.
            "cache": getattr(mc, "_cache", None),
            "wl_floor": np.maximum(wl, 0.2).astype(np.float32),
            # Chỉ cho dòng chẩn đoán DEBUG của `_lama_chay`: gốc hộp cần-tính trong toạ độ khung.
            "oy": y0 + ny0, "ox": x0 + nx0,
        }
    except Exception:
        # Hợp đồng «suy giảm, không sập»: mọi bất thường (thiếu keyframe, mask rỗng…) đều
        # trả None — reduce đi đường tần-số y như máy không có model.
        return None


def _dao_tang_hai(soft0: np.ndarray, depth: np.ndarray, cho_phep: np.ndarray,
                  cand2: np.ndarray, grown: np.ndarray,
                  veto: np.ndarray | None = None) -> np.ndarray | None:
    """
    ĐẢO RÃNH TẦNG HAI cho vá dải — xem khối `_VA_DEPTH_SEED`. Trả mask bool các component
    hysteresis (hạt `cand2`, đuôi soft0 ≥ `_LAMA_SOFT_WEAK` ∧ depth ≥ `_VA_DEPTH_WEAK`, trong
    `cho_phep`, cầu 3 px — cùng khuôn tầng LaMa) KHÔNG chạm pixel nào của `grown` (tầng một),
    hoặc None khi không có đảo nào.

    CHỈ THÊM ĐẢO: component tầng hai chạm tầng một bị bỏ NGUYÊN khối — nới component cũ là lối
    đã đo và bác (nasal −0,045 / cheek −0,031, xem khối hằng). `grown ⊆ weak2` theo cấu tạo
    (ngưỡng tầng một chặt hơn trên cùng `cho_phep`), nên «chạm» = «chung nhãn weak2».

    `veto` = mảng CẤM ĐẢO: đảo nào chạm nó bị bỏ NGUYÊN khối. `_lama_mask` truyền hợp của hai
    thứ, cả hai đều là chỗ mà dải tối ĐỘ SÂU VỪA là BÓNG GIẢI PHẪU chứ không phải nếp — đảo
    tầng hai là tín hiệu yếu hơn tầng một (depth 0,03–0,10) nên phải đứng xa chúng hơn:

    · hành lang DA ĐÒI-LẠI-TỪ-CHÂN-TÓC (delta reclaim nở 0,02·IPD — CHÍNH mảng mà `_lama_mask`
      trừ khỏi hạt LaMa; tầng một chỉ trừ khỏi HẠT). Đo Henry forehead_100 (19/09): đúng hai
      đảo lớn nhất của tầng hai (319 px và 211 px, dày 0,038/0,032·IPD) là hai dải dọc ở THÁI
      DƯƠNG kề tóc bạc, vành chạm delta 1,00 và 0,21; mọi đảo nếp trán khác vành delta = 0. Tóc
      bạc không đủ tối cho cổng «kề mảng đen» (0,30) bắt — phải là delta.
    · VÀNH MẮT: dải cấm mắt+mày nở thêm đúng lề `rg_eye` (0,035·IPD) của chính nó — cùng tinh
      thần phán quyết 30/07 «quanh mắt không inpaint». Đo bộ an toàn corpus mọi thanh = 100
      (19/09): bóng HỐC MẮT TRONG (khoé mắt trong) của ffhq_05565 — đảo
      226 px, dày 0,044·IPD, dài/dày 2,5, sát mép dải cấm mắt — bị lấp thành MỘT ĐĨA SÁNG tròn
      nhìn thấy rõ; ffhq_03807 cùng chỗ (dày 0,042) bị làm nhạt bóng khoé mắt. Đảo nếp thật của
      marionette/rãnh cười không ở gần mắt nên không mất gì.
    Bảng tra theo nhãn thay `np.isin`: hộp 45 MP ~16 Mpx, `isin` quét cả hộp.
    """
    weak2 = (soft0 >= _LAMA_SOFT_WEAK) & (depth >= _VA_DEPTH_WEAK) & cho_phep
    n_w2, lbl_w2 = cv2.connectedComponents(weak2.astype(np.uint8), 8)
    if n_w2 <= 1:
        return None
    seed_d2 = cv2.dilate(cand2.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
    giu = np.zeros(n_w2, bool)
    giu[lbl_w2[seed_d2 & weak2]] = True
    giu[lbl_w2[grown & weak2]] = False           # chạm tầng một ⇒ bỏ cả component
    if veto is not None:
        giu[lbl_w2[veto & weak2]] = False        # chạm hành lang chân tóc ⇒ bỏ cả component
    giu[0] = False
    if not bool(giu.any()):
        return None
    return giu[lbl_w2]


def _lap_day(img: np.ndarray, biet: np.ndarray) -> np.ndarray:
    """
    PUSH-PULL: lấp phần `biet == 0` của `img` (H×W×C float32) bằng khuếch tán từ phần đã
    biết; pixel đã biết trả về NGUYÊN giá trị. Tất định, O(N), không tham số theo pixel nên
    bất biến theo thang: mask rộng bao nhiêu thì tháp tự sâu bấy nhiêu tầng.

    Vì sao KHÔNG `cv2.inpaint`: TELEA trên float32 thang 0..1 trả RÁC (đo 18/09, cv2 5.0.0:
    giá trị −1,10..2,30 trên ảnh 0,5 — chuẩn hoá gradient của nó giả định thang 0..255), còn
    NS kéo dài đẳng sắc — tức NỐI NÉT, đúng cái bệnh của LaMa mà nhánh này sinh ra để tránh.
    """
    c = img * biet[..., None]
    w = biet
    tang = [(c, w)]
    # Xuống tầng tới khi MỌI pixel có láng giềng đã-biết áp đảo (w ≥ 0,5) — tầng đó chia
    # c/w là ổn định; sàn 4 px chặn ảnh suy biến.
    while min(c.shape[:2]) > 4 and float(w.min()) < 0.5:
        c = cv2.pyrDown(c)
        w = cv2.pyrDown(w)
        tang.append((c, w))
    c, w = tang[-1]
    f = c / np.maximum(w, 1e-4)[..., None]
    for c, w in reversed(tang[:-1]):
        up = cv2.pyrUp(f, dstsize=(c.shape[1], c.shape[0]))
        f = c + (1.0 - np.clip(w, 0.0, 1.0))[..., None] * up
    return f


def _va_dai(job: dict, hard: np.ndarray) -> tuple[np.ndarray, np.ndarray] | None:
    """
    VÁ DẢI-GIỚI-HẠN — xem khối chú thích `_VA_GROW_K`. Trả (patch, w) cùng khổ hộp cần-tính
    (patch = `sim` với low+mid trong mask rãnh thay bằng khuếch tán từ vai, dải cao giữ
    nguyên; w mềm 0..1) hoặc None khi không component nào qua cổng.

    `hard` = mask các ô LaMa ĐÃ ĐẬU của lượt này: vá dải chỉ nhận component LaMa bỏ lại (rớt
    nghiệm thu / dưới min-span / quá trần ô-diện tích). KHÔNG đọc amount, chỉ đọc `job` (bản
    sao tự đủ) ⇒ chạy được ở cả request lẫn luồng nền, trùng bit hai nơi như `_lama_chay`.
    """
    lbl = job["lbl"]
    stats = job["stats"]
    ipd = float(job["ipd"])
    co = lbl > 0
    if not bool(co.any()):
        return None
    n = int(stats.shape[0])
    rg = max(1, int(round(_VA_GROW_K * ipd)))
    # Ba cổng theo COMPONENT (bảng tra theo nhãn — một lượt quét, không vòng lặp theo ô).
    #
    # CẮT VỀ HỘP BAO ỨNG VIÊN trước khi đo dày (mũi-E, 18/09): distanceTransform quét CẢ hộp
    # cần-tính cho vài nghìn pixel mảnh — 15,5 ms ở hộp 45 MP (4369×3810, đo 18/09). Cắt
    # KHÔNG đổi phán quyết: tập pixel-nền trong lát là TẬP CON của tập nền cả hộp nên dt lát
    # ≥ dt thật (chỉ CHẶT hơn), mà lề ≥ nửa trần dày nên mọi pixel dt ≤ lề trùng khít — pixel
    # dày hơn lề thì rớt cổng ở cả hai cách tính.
    ys_c = np.flatnonzero(co.any(1))
    xs_c = np.flatnonzero(co.any(0))
    pad_d = max(int(_VA_DAY_K * ipd / 2.0) + 2, 2 * rg + 1)
    c0, c1 = max(0, int(ys_c[0]) - pad_d), min(co.shape[0], int(ys_c[-1]) + 1 + pad_d)
    d0, d1 = max(0, int(xs_c[0]) - pad_d), min(co.shape[1], int(xs_c[-1]) + 1 + pad_d)
    co_l, lbl_l = co[c0:c1, d0:d1], lbl[c0:c1, d0:d1]
    dt = cv2.distanceTransform(np.ascontiguousarray(co_l, np.uint8), cv2.DIST_L2, 3)
    day = np.zeros(n, np.float32)
    np.maximum.at(day, lbl_l[co_l], dt[co_l])
    dat = (2.0 * day) <= _VA_DAY_K * ipd
    span = np.maximum(stats[:, 2], stats[:, 3]).astype(np.float32)
    dat &= span >= max(3.0, _VA_MIN_SPAN_K * ipd)
    dat[0] = False
    # Ô LaMa đã đậu phủ component nào thì component đó là của LaMa — kể cả phần thò ra
    # ngoài cửa sổ `cell_max` (nó đã được `cont`-taper của LaMa lo).
    cham = np.zeros(n, bool)
    cham[np.unique(lbl[co & (hard > 0.0)])] = True
    dat &= ~cham
    if not bool(dat.any()):
        return None

    # Cổng «kề mảng đen» — hỏi ĐÚNG CÂU NHỊ PHÂN mà cổng cần: vành 2×nở của component có
    # chạm pixel nào sâu hơn `_VA_DEPTH_VANH` không? Nở CHÍNH MẢNG ĐEN rồi hỏi từng
    # component có dẫm vào (đĩa ellipse đối xứng: p ∈ vành(C) ⇔ C ∩ đĩa(p) ≠ ∅, nên hai
    # cách cho cùng phán quyết).
    #
    # VÌ SAO KHÔNG nở ẢNH NHÃN (bản 03:45 làm vậy, SAI — phản biện 18/09): `cv2.dilate` lấy
    # MAX, nên ở chỗ hai vành chồng nhau nhãn LỚN nuốt luôn pixel của nhãn nhỏ; mảnh nhãn
    # nhỏ MẤT phần vành ấy và LỌT cổng đáng lẽ phải chặn. Dựng lại được trên chính hàm này
    # (ipd 203, rg 3): một mảnh 2×20 cạnh mảng depth 0,45 bị chặn khi đứng một mình, thêm
    # mảnh 2×20 thứ hai cách 6 px (nhãn 2 nuốt mảng đen) là mảnh đầu QUA cổng, patch đổi
    # 30,6/255 với trọng số 1,0 — đúng hình học cụm mảnh vụn marionette/khoé miệng mà nhánh
    # này sinh ra để phục vụ. Cách mới không có nhãn trong phép nở nên không có chỗ để cướp.
    #
    # `dilate_ellipse` (O(N), trùng bit `cv2.dilate` đĩa ellipse — gate EN-01) thay cho
    # cv2.dilate kernel (4rg+1)², và nở TRÊN LÁT (lề đã ≥ 2·rg + 1 nên mảng đen ngoài lát
    # không thể với tới component nào): đo 18/09 trên hộp 45 MP (4369×3810) có mảng đen thật
    # (tóc + mi + lỗ mũi + khe miệng, 13,6 % diện tích), hai cổng cộng lại 157/412/716 ms ở
    # ipd 900/1700/2300 → còn 4,3/4,7/5,3 ms; TRỌN `_va_dai` ở ipd 2300: 1 075 ms → 160 ms
    # (phần còn lại là `sim.copy()` 200 MB + blur/push-pull trên hộp bao mask — cùng bậc với
    # `patch = base.copy()` của vòng ô LaMa). Phán quyết không đổi: trên 621 component tổng
    # hợp (gồm 315 ca hình học CỤM) bản cắt lát trùng khít thước «vành từng component», còn
    # bản nở-ảnh-nhãn cho LỌT sai 146/315 ở hình học cụm; ảnh ra trùng BIT bản không cắt
    # (fixture thật, mọi thanh 100, có và không có rãnh tổng hợp).
    den = dilate_ellipse(np.ascontiguousarray(job["depth"][c0:c1, d0:d1]) > _VA_DEPTH_VANH,
                         2 * rg)
    xau = np.zeros(n, bool)
    xau[np.unique(lbl_l[co_l & den])] = True
    dat &= ~xau
    ranh = dat[lbl] & co
    if int(ranh.sum()) < 12:                      # cùng sàn «mẩu quá nhỏ» với vòng ô LaMa
        return None

    # Nở phủ sườn rãnh, kẹp trong vùng da bật ∧ ngoài dải cấm (CÙNG `clamp` với ô LaMa —
    # guard mắt+mày, môi, mũi giữ nguyên) ∧ ngoài ô LaMa đã đậu.
    mg = dilate_ellipse(ranh, rg) & (job["clamp"] > 0.5) & (hard <= 0.0)
    ys = np.flatnonzero(mg.any(1))
    xs = np.flatnonzero(mg.any(0))
    if ys.size == 0 or xs.size == 0:
        return None
    sim = job["sim"]
    sigma_hi = float(job["sigma_hi"])
    # Hộp bao + lề: bán kính kernel G(σ_hi) (lát trong hộp không nhìn thấy biên replicate
    # của mảnh — cùng lập luận `_hop`) + vành ngữ cảnh cho push-pull.
    pad = _ban_kinh_gauss(sigma_hi) + 4 * rg + 8
    hgt, wdt = mg.shape
    a0, a1 = max(0, int(ys[0]) - pad), min(hgt, int(ys[-1]) + 1 + pad)
    b0, b1 = max(0, int(xs[0]) - pad), min(wdt, int(xs[-1]) + 1 + pad)
    sb = np.ascontiguousarray(sim[a0:a1, b0:b1])
    mb = mg[a0:a1, b0:b1]
    low = _gblur(sb, sigma_hi)
    lap = _lap_day(low, (~mb).astype(np.float32))
    # Dải cao của CHÍNH `sim` cộng lại nguyên vẹn: patch − sim = lap − low, tức thay đổi
    # chỉ nằm ở thang > σ_hi và chỉ trong mask — lỗ chân lông đi qua theo đúng đại số.
    patch = sim.copy()
    patch[a0:a1, b0:b1] = np.clip(lap + (sb - low), 0.0, 1.0)
    # TRỌNG SỐ: feather của mask ∧ `clamp` ĐÃ LÀM MỀM CÙNG σ. Vì sao phải kẹp LẠI (phản biện
    # 18/09): mềm hoá thổi trọng số RA NGOÀI `mg`, mà ngoài mask patch ≡ `sim` từng bit
    # (push-pull trả NGUYÊN pixel đã biết) — nên mỗi pixel w > 0 ngoài mask kéo kết quả về
    # MỨC-100 mô phỏng, kể cả nơi thanh chưa tới 100 hay ở màng mask vùng (wsub < 1, `res0`
    # còn nhạt hơn `sim`), và kể cả nơi dải cấm giải phẫu (môi/mũi/mí) đang che. Nhân `clamp`
    # mềm: w tắt TRƯỚC khi chạm dải cấm và ngoài vùng da bật — cùng vai trò `wdiff` của
    # nhánh ô LaMa («weight chỉ sống nơi được phép sửa»), chỉ khác là ở đây bản đồ «thật sự
    # đổi» chính là `mg` nên chỉ còn thiếu phép kẹp.
    fea = max(1.0, _VA_FEATHER_K * ipd)
    kc = np.ascontiguousarray(job["clamp"][a0:a1, b0:b1])
    # `clamp` mềm hoá cùng σ rồi KÉO VỀ 0 ĐÚNG Ở BIÊN (×2 − 1) và nhân lại mask cứng: ra
    # khỏi dải cho phép trọng số bằng 0 TUYỆT ĐỐI (đo được bằng gate), mà chỗ cắt cứng thì
    # giá trị đã ≈ 0 nên không sinh cạnh mới.
    khoa = np.clip(_gblur(kc, fea) * 2.0 - 1.0, 0.0, 1.0) * (kc > 0.5)
    w = np.zeros(mg.shape, np.float32)
    w[a0:a1, b0:b1] = np.clip(_gblur(mb.astype(np.float32), fea) * 1.6, 0.0, 1.0) * khoa
    if _LOG.isEnabledFor(logging.DEBUG):
        _LOG.debug("[vá-dải] %d/%d component qua cổng · mask %dpx · |lấp−low| max %.1f/255",
                   int(dat.sum()), n - 1, int(mg.sum()),
                   float(np.abs(lap - low)[mb].max()) * 255.0)
    return patch, w


def _lama_chay(job: dict, chi_memo: bool = False, kiem_huy=None,
               ) -> tuple[np.ndarray, np.ndarray, np.ndarray] | tuple[None, None, None] | None:
    """
    NỬA ĐẮT của đường LaMa: vòng vá ô + nghiệm thu Frangi + giữ-dải-cao + trọng số mềm —
    NGUYÊN VĂN từng phép của thân `_lama_lop` cũ, chỉ đổi chỗ đứng. Chạy ở CẢ hai nơi:
    trong request (đường xuất/tile qua `_lama_lop`) và ở luồng nền (`_lama_nen_worker` khi
    preview nét treo LaMa) — job tự đủ nên hai nơi cho cùng kết quả từng bit, và ô nào đã
    vá thì nằm trong memo nội-dung của MaskCache cho lượt sau khỏi trả tiền model.

    `chi_memo=True` = THĂM-DÒ KHÔNG-MODEL: chạy đúng vòng vá nhưng ô nào CHƯA có sẵn trong
    memo nội-dung thì trả None NGAY (nghĩa «cần model, chưa ghép được»); mọi ô đều có sẵn
    thì trả trọn bộ ba — TRÙNG BIT với lượt đồng bộ vì cùng code, cùng thứ tự, cùng giá trị
    memo. Đây là đường GHÉP-LẠI của preview: đổi qua lại giữa hai tập thanh, hoặc mặt thứ
    N của ảnh nhiều mặt sau khi luồng nền vá xong một lần — khung đầy về ngay trong request,
    không treo, không chạy lại model. None CHỈ có nghĩa ở chế độ thăm-dò; hai chế độ kia
    giữ nguyên hợp đồng cũ (bộ ba hoặc (None, None, None)).
    """
    try:
        cache = job.get("cache") if chi_memo else None
        base = job["base"]
        sim = job["sim"]
        depth = job["depth"]
        sigma_hi = job["sigma_hi"]
        comps = job["comps"]
        lbl = job["lbl"]
        stats = job["stats"]
        score_map = job["score_map"]
        cell_max = job["cell_max"]
        rg_c = int(job["rg_c"])
        clamp = job["clamp"]
        area_cap = job["area_cap"]
        hgt, wdt = int(job["hgt"]), int(job["wdt"])
        ipd = job["ipd"]
        t = job["t"]
        memo = job["memo"]
        from . import inpaint_lama

        # VÁ TỪNG Ô + NGHIỆM THU TỪNG Ô trong cùng một vòng. Ô sau nhìn thấy ô trước làm
        # ngữ cảnh (nối chuỗi trên `patch`, thứ tự tất định theo điểm sâu dần). Trần chi
        # phí đếm theo LƯỢT MODEL (kể cả ô rớt nghiệm thu — tiền đã trả); mỗi ô memo theo
        # HASH (ảnh hộp cắt + mask hộp cắt) trong MaskCache — khuôn `blemish._lama_patch`.
        patch = base.copy()
        hard = np.zeros((hgt, wdt), np.float32)
        hard_core = np.zeros((hgt, wdt), np.float32)
        runs = 0
        n_accept = 0
        for _sc, ci in comps:
            if runs >= _LAMA_MAX_CELLS:
                break
            if not chi_memo and kiem_huy is not None:
                kiem_huy()
            cell = (lbl == ci).astype(np.float32)
            bw, bh = int(stats[ci, 2]), int(stats[ci, 3])
            if max(bw, bh) > cell_max:
                # Component dài quá trần: giữ cửa sổ `cell_max` quanh điểm sâu nhất CỦA NÓ.
                _mn, _mx, _l, loc = cv2.minMaxLoc(score_map * cell)
                cx, cy = int(loc[0]), int(loc[1])
                wy0 = min(max(0, cy - cell_max // 2), max(0, hgt - cell_max))
                wx0 = min(max(0, cx - cell_max // 2), max(0, wdt - cell_max))
                win = np.zeros((hgt, wdt), np.float32)
                win[wy0:wy0 + cell_max, wx0:wx0 + cell_max] = 1.0
                cell *= win
            # NỞ mask phủ trọn bề ngang rãnh + vai sáng (xem `_LAMA_GROW_K`), rồi kẹp lại
            # trong vùng da bật ∧ ngoài dải cấm để phần nở không bò lên môi/mũi/mí.
            #
            # `dilate_ellipse` THAY `cv2.dilate(cell, se_c)` (27/08/2026, mũi E): `cell` là
            # mask 0/1 (component ∧ cửa sổ 0/1) nên «max trong đĩa» = «có hạt trong đĩa» —
            # cùng lập luận với ba lượt nở guard trong `_lama_mask`, và trùng bit theo gate
            # EN-01 (`test_dilate_ellipse`). VÌ SAO ĐÁNG: cv2.dilate quét kernel (2r+1)² trên
            # CẢ hộp cần-tính cho TỪNG ô — đo 27/08 BCPP_03062026_L3_8 45 MP (hộp 4369×3810,
            # r=43): 257+277 ms cho 2 ô; `dilate_ellipse` tự cắt về hộp bao ô nới r nên còn
            # ~10 ms/ô. Ảnh nhiều ô lãi tuyến tính theo số ô.
            core = cell
            cell = dilate_ellipse(cell > 0, rg_c).astype(np.float32) * clamp
            n_px = float(cell.sum())
            if n_px < 40.0:                       # mẩu rãnh quá nhỏ — không đáng một lượt model
                continue
            if float(hard.sum()) + n_px > area_cap:
                continue                          # quá trần diện tích: phần này đi tần-số
            box = inpaint_lama.region_box(patch.shape[:2], cell)
            if box is None:
                continue
            ys, xs = box
            cut = np.ascontiguousarray(patch[ys, xs])
            cm = np.ascontiguousarray(cell[ys, xs])
            hh = hashlib.blake2b(digest_size=16)
            hh.update(cut.tobytes())
            hh.update(cm.tobytes())
            key = f"wrinkle:lama:v1:{cut.shape}:{ys.start},{xs.start}:{hh.hexdigest()}"
            if chi_memo and (cache is None or key not in cache):
                return None                       # ô chưa vá — thăm-dò dừng, để luồng nền lo
            make = lambda: inpaint_lama.inpaint(cut, cm)      # noqa: B023 — gọi ngay dòng dưới
            runs += 1
            # Nhánh thăm-dò đọc THẲNG cache[key] — cùng giá trị `memo(key, …)` sẽ trả khi
            # key đã có, nên hai nhánh trùng bit; khác duy nhất là nhánh này KHÔNG BAO GIỜ
            # được quyền tính.
            r = (cache[key] if chi_memo
                 else (memo(key, make) if callable(memo) else make()))
            if r is None or not bool(np.isfinite(r).all()):
                return None, None, None           # model lỗi → weight 0 TOÀN CỤC
            # DÁN VỚI RAMP RỘNG: composite của `inpaint` dùng mask mềm σ1.5 — tại ĐẦU ô nơi
            # rãnh chạy tiếp vào vùng veto (râu/biên vùng), bước chuyển da-vẽ→rãnh-còn chỉ
            # ~3px và Frangi đọc SEAM đó là ridge mới (đo: cụm 114px tại (728,416) nuốt hết
            # phần thắng của ô). Blend lại với ramp σ4 kéo bước chuyển ra ~10px.
            s_end = np.clip(_gblur(cm, 4.0) * 1.15, 0.0, 1.0)[..., None]
            r2 = cut * (1.0 - s_end) + r * s_end
            # NGHIỆM THU bằng CHÍNH Frangi trên vành mask nở 7px, so với ĐƯỜNG TẦN-SỐ mô
            # phỏng — xem `_LAMA_ACCEPT`. Đo trên ứng viên dán THẬT (`r2`, đã ramp): seam
            # nào sống sót ramp thì hiện nguyên hình; hộp nhỏ nên hai ridge_map ~vài chục ms.
            g_sim = cv2.cvtColor(np.ascontiguousarray(sim[ys, xs]), cv2.COLOR_BGR2GRAY)
            g_r2 = cv2.cvtColor(np.ascontiguousarray(r2, np.float32), cv2.COLOR_BGR2GRAY)
            mseam = cv2.dilate(cm, np.ones((15, 15), np.float32)) > 0.5
            # `ipd` = float(face.ipd) — Face.ipd đã là float thuần (landmarks dựng bằng
            # float()), nên đổi tên không đổi một bit nào của ridge_map.
            rd_f = float(ridge_map(g_sim, ipd, t)[mseam].sum())
            rd_p = float(ridge_map(g_r2, ipd, t)[mseam].sum())
            rot = (rd_f > 1e-6 and rd_p > _LAMA_ACCEPT * rd_f
                   and rd_p > rd_f + _LAMA_ACCEPT_ABS)
            if _LOG.isEnabledFor(logging.DEBUG):
                _LOG.debug("[lama] ô (%d,%d) %dpx score=%.2f ridge/tần-số=%.3f (+%.1f) %s",
                           job['oy'] + ys.start, job['ox'] + xs.start, int(n_px), _sc,
                           rd_p / max(rd_f, 1e-6), rd_p - rd_f, 'RỚT' if rot else 'ĐẬU')
            if rot:
                continue                          # ô rớt nghiệm thu — không dán, không weight
            patch[ys, xs] = r2
            np.maximum(hard, cell, out=hard)
            np.maximum(hard_core, core * cell, out=hard_core)
            n_accept += 1
        # VÁ DẢI cho phần LaMa bỏ lại (RT-01, 18/09) — xem `_va_dai`. Tính SAU vòng ô vì nó
        # cần biết ô nào đã đậu; rẻ (không model) nên lượt thăm-dò `chi_memo` cũng tính —
        # hai chế độ trùng bit như cũ.
        va = _va_dai(job, hard)
        if n_accept == 0:
            if va is None:
                return None, None, None
            return va[0], va[1], job["wl_floor"]

        # BẢN ĐỒ «MODEL THẬT SỰ VẼ»: weight chỉ được sống nơi patch khác gốc. Không có nó,
        # vành feather của weight thò ra NGOÀI mask (nơi patch == gốc) và blend kéo kết quả
        # tần-số NGƯỢC về ảnh gốc — đúng tại đoạn rãnh chạy tiếp ở hai đầu ô, tức tự lộ lại
        # nếp đậm nhất (đo cheek 08/08: att zone ON thấp hơn OFF 0.04 dù từng ô đều sạch).
        d_paint = np.abs(patch - base).sum(axis=2)
        wdiff = np.clip(_gblur((d_paint > 0.004).astype(np.float32), 2.5) * 1.3,
                        0.0, 1.0)

        # GIỮ-DẢI-CAO CÓ KHOÉT LÕI RÃNH. Công thức khối treo cũ `low(LaMa) + high(gốc)`
        # nguyên văn bị ĐO bác bỏ (08/08, patch_cheek_100_c1): nét rãnh cắt ngang chỉ 2–4px
        # nên phần lớn biên độ của nó nằm ở DẢI CAO — cộng nguyên high(gốc) là tự tay vẽ lại
        # rãnh lên da model vừa xoá (ridge trong ô: gốc 146.5, tần-số 20.6, LaMa+high(gốc)
        # 39.9). Sửa: high lấy từ GỐC ở mọi nơi (lỗ chân lông thật — texture_keep gate đo
        # ở ridge<0.06, tức NGOÀI lõi rãnh, nghĩa gate không đổi) TRỪ trong lõi rãnh
        # (`hard_core`, mask TRƯỚC nở — đúng bề ngang nét tối) lấy high của chính LaMa:
        # chỗ đó da là da model, kết cấu phải của model, không được mang nét gốc về.
        low_lama = _gblur(patch, sigma_hi)
        hi_lama = patch - low_lama
        hi_goc = base - _gblur(base, sigma_hi)
        cs = np.clip(_gblur(hard_core, 1.5), 0.0, 1.0)[..., None]
        patch = low_lama + hi_goc * (1.0 - cs) + hi_lama * cs
        np.clip(patch, 0.0, 1.0, out=patch)

        # Trọng số mềm: feather của mask ô ∧ bản đồ «model thật sự vẽ» — KHÔNG nở ra ngoài
        # (xem `wdiff`; mask ô sau hysteresis dày 10–15px nên lõi vẫn ~1.0). Feather
        # 0.02·IPD: tại ĐẦU ô nơi rãnh chạy tiếp vào vùng bị veto (râu/biên vùng), chuyển
        # tiếp da-vẽ↔rãnh-còn phải thoải ~10px — feather 2px tạo SEAM mà Frangi đọc là ridge
        # mới (đo cheek: một cụm 114px tại (728,416) ăn trọn phần thắng của ô).
        w = np.clip(_gblur(hard, max(3.0, 0.02 * ipd)), 0.0, 1.0) * wdiff

        # TAPER THEO «RÃNH CÒN CHẠY TIẾP»: nơi NGOÀI mask vẫn còn điểm sâu (depth ≥ ngưỡng —
        # dùng depth THÔ vì phần rãnh bị veto tóc/biên vùng đã biến mất khỏi soft0, nhưng
        # vẫn hiện nguyên trên ảnh), da-vẽ đầy lực sẽ chặt cụt nét tối và Frangi đọc chỗ
        # chặt là ridge MỚI (seam (728,416): một cụm ăn hết phần thắng). Lịm w về 0 trong
        # ~5px quanh mọi điểm sâu ngoài mask: kết quả tần-số (rãnh đã nhạt) làm cầu nối.
        cont = ((depth >= _LAMA_DEPTH_THR) & (hard <= 0.0)).astype(np.float32)
        w *= np.clip(1.0 - _gblur(cont, 5.0), 0.0, 1.0)
        if va is not None:
            # GHÉP hai patch vào MỘT bộ (patch, w) — dạng tuple của cụm Q không đổi nên
            # `_lop_key`/`reduce` không phải biết gì thêm. LaMa ưu tiên: vá dải chỉ nhận
            # phần trọng số LaMa chưa dùng (1 − w); nơi cả hai bằng 0 giữ patch LaMa (đuôi
            # nhân lam = 0 ở đó — giá trị không được đọc).
            wv = va[1] * (1.0 - w)
            tong = w + wv
            co_w = tong > 1e-6
            tron = (patch * w[..., None] + va[0] * wv[..., None]) / np.maximum(tong, 1e-6)[..., None]
            patch = np.where(co_w[..., None], tron, patch).astype(np.float32)
            w = np.clip(tong, 0.0, 1.0)
        # `wl_floor` = np.maximum(wl, 0.2) tính sẵn ở nửa rẻ — cùng phép, cùng bit.
        return patch, w, job["wl_floor"]
    except Exception as exc:
        if exc.__class__.__name__ == "Cancelled":
            raise
        # Hợp đồng «suy giảm, không sập»: mọi bất thường (mask rỗng, lỗi ORT…) đều trả
        # None — reduce đi đường tần-số y như máy không có model. Riêng THĂM-DÒ thì lỗi
        # nghĩa là «chưa kết luận được» chứ không phải «chung cuộc không có LaMa» — trả
        # None để luồng nền tính thật; trả (None,)*3 ở đây là đóng đinh khung tần-số
        # thành bản chót trong khi lượt đồng bộ lẽ ra có patch.
        return None if chi_memo else (None, None, None)


def _lop_qua_memo(bgr: np.ndarray, face: Face, t: EngineTuning, mc,
                  editable: np.ndarray | None, hair: np.ndarray | None, active: tuple,
                  box: tuple[int, int, int, int], wsub: np.ndarray,
                  lama: bool = True, lama_nen: bool = False,
                  memo: "_LopMemo | None" = None,
                  tier: tuple | None = None, kiem_huy=None) -> tuple[tuple | None, bool]:
    """
    Cụm Q đi qua memo. Mảng trả ra CHỈ-ĐỌC khi đến từ memo — đuôi không ghi vào chúng.
    TRẢ `(lop, pending)` từ 09/08/2026 — `pending=True` nghĩa là `lop` là bản TẦN-SỐ và
    luồng nền đang đắp LaMa; caller duy nhất là `reduce`, nó đẩy cờ này lên thread-local
    cho pipeline khai `lamaPending` và chặn cache khung.

    `hair` vào khoá memo theo ĐÚNG cơ chế của `editable`: so từng byte (`_bang_byte`) chứ
    không nhét tobytes vào `_lop_key` — nó nhân thẳng vào `soft0` trong `_lop_tan_so`, quên
    so là preview trả bản cũ với mask tóc cũ.

    `lama_nen=True` (chỉ đường PREVIEW NÉT truyền): memo trượt thì trả ngay tuple tần-số
    (nhanh cỡ draft) và xếp job LaMa cho `_lama_nen_worker`; đường XUẤT + `/tile` giữ
    nguyên `lama_nen=False` — chờ đủ LaMa, bản xuất phải trọn, sha không được đổi.

    `memo`/`tier` (UNIFY PHA 3): ô của PHIÊN gọi + nhãn tầng. None ⇒ ô dự bị module, tức
    đúng hành vi trước PHA 3 (đường xuất/tile/bench/test). Trạm LaMa nền thì KHÔNG theo
    phiên — xem `_TramLamaLop`.
    """
    if (_LAYER_OFF or bgr.shape[0] * bgr.shape[1] > _LAYER_MAX_PX
            or not bgr.flags.c_contiguous):
        # Ngoài trần memo thì cũng ngoài đường treo: không có memo để lượt-sau nhận bản
        # đầy, treo ở đây là LaMa không bao giờ tới nơi. Khổ này chỉ có export/tile đi —
        # hai đường vốn phải đồng bộ.
        return _lop_tan_so(bgr, face, t, mc, active, box, wsub, hair, lama, kiem_huy=kiem_huy), False

    key = _lop_key(face, t, active, lama) + (tier,)
    m = memo if memo is not None else _LOP_MEMO
    #: Khoá hàng đợi của trạm: (Ô, khoá) — hai phiên treo cùng lúc không đè job của nhau.
    tkey = (m, key)
    #: HIT-đang-treo mà caller CHỜ ĐỦ (xuất/tile) — xử NGOÀI khoá, xem khối dưới.
    hit_cho_du = None
    with m.lock:
        s = m.src
        if (m.key == key and m.lop is not None and s is not None
                and s.shape == bgr.shape and s.dtype == bgr.dtype
                and bool((s.view(np.uint8) == bgr.view(np.uint8)).all())
                and _bang_byte(m.edit, editable) and _bang_byte(m.hair, hair)):
            if m.pending and lama and not lama_nen:
                # CHẶN-MERGE phản biện 09/08: đường XUẤT (fastResize ⌘E cùng khổ preview →
                # bgr trùng byte) HIT phải ô đang treo — trả tuple tần-số là file xuất
                # THIẾU lớp LaMa, sha phụ thuộc ĐỒNG HỒ (xuất sớm ≠ xuất muộn). Caller
                # chờ-đủ không bao giờ được nhận bản treo: chạy nốt job NGAY TẠI CHỖ
                # (ngoài khoá — model 2-8s không được cầm lock).
                with _TRAM.lock:      # chiều khoá ô→trạm, xem chú thích ở `_TRAM`
                    hit_cho_du = (_TRAM.want.get(tkey), s, m.lop)
            else:
                return m.lop, m.pending
        if hit_cho_du is None:
            # Nguồn/khoá đổi: thay ô ngay dưới khoá, tính NGOÀI khoá (50–180 ms — cùng lý
            # do «không cầm khoá suốt» với `color._doan_qua_memo`).
            # Đóng dấu «vừa có thay đổi» cho gate lặng của worker nền — CHỈ đường trượt này
            # đóng dấu; đường trúng (kể cả poll `lamaPending`) không, xem
            # `_TramLamaLop.doi_ts`. Dấu nằm ở TRẠM (toàn tiến trình): kéo ở phiên nào thì
            # worker cũng phải im ở mọi phiên — CPU chỉ có một bộ.
            with _TRAM.lock:
                _TRAM.doi_ts = nhip_keo.moc_lang(time.monotonic(), _LAMA_NEN_YEN_S)  # khung CHỐT mở cổng lặng ngay — xem nhip_keo
            src_snap = _khoa_doc(bgr.copy())
            m.src = src_snap
            m.edit = None if editable is None else _khoa_doc(
                np.ascontiguousarray(editable).copy())
            m.hair = None if hair is None else _khoa_doc(
                np.ascontiguousarray(hair).copy())
            m.key = None
            m.lop = None
            m.pending = False

    if hit_cho_du is not None:
        # ── HIT-ĐANG-TREO cho caller CHỜ-ĐỦ: hoàn tất LaMa đồng bộ rồi mới trả ──────────
        muc, src_hit, lop_hit = hit_cho_du
        if muc is not None:
            # Job của đúng khoá này còn trong hàng đợi — chạy nó tại đây (chi_memo=False =
            # tính thật; per-cell memo nội-dung đỡ phần đã ấm). Model hỏng → parts None →
            # ghép (None,None,None): ĐÚNG hành vi đường đồng bộ khi model hỏng.
            # `muc[4]` = `job` — suất hàng đợi nay là (ô, src_snap, key, lop, job), ô nằm
            # ở đầu vì worker cần nó để biết ghi kết quả về ĐÂU (PHA 3).
            parts = _lama_chay(muc[4], chi_memo=False, kiem_huy=kiem_huy)
            with m.lock:
                if m.src is src_hit and m.key == key:
                    if not m.pending:
                        # Luồng nền vừa về đích trước ta — bản trong memo đã trọn.
                        return m.lop, False
                    lopx = m.lop[:7] + (tuple(parts) if parts is not None
                                        else (None, None, None))
                    for a in lopx:
                        if isinstance(a, np.ndarray):
                            _khoa_doc(a)
                    m.lop = lopx
                    m.pending = False
                    with _TRAM.lock:
                        _TRAM.want.pop(tkey, None)
                    return lopx, False
            # Memo bị lượt render khác chiếm giữa chừng — rơi xuống tính đồng bộ trọn.
        # Job đã bị worker cầm đi / bị đuổi khỏi hàng: tính đồng bộ TRỌN từ đầu, không
        # đụng memo (memo sẽ tự lắng theo luồng nền) — đắt hơn nhưng đúng, và hiếm.
        lop = _lop_tan_so(bgr, face, t, mc, active, box, wsub, hair, lama, kiem_huy=kiem_huy)
        if lop is not None:
            for a in lop:
                if isinstance(a, np.ndarray):
                    _khoa_doc(a)
        return lop, False

    if lama and lama_nen:
        # ── ĐƯỜNG TREO: tần-số ngay bây giờ, LaMa ở luồng nền ────────────────────────────
        lop, job = _lop_tan_so(bgr, face, t, mc, active, box, wsub, hair, lama,
                               defer_lama=True)
        if lop is not None and job is not None:
            # THĂM-DÒ trước khi treo: mọi ô của lượt này đã nằm sẵn trong memo nội-dung
            # MaskCache (đổi qua lại giữa hai tập thanh; mặt thứ N của ảnh nhiều mặt sau
            # khi luồng nền vá xong một lần — memo K=1 chỉ giữ được MỘT khoá nên đây là
            # đường VỀ duy nhất của các mặt còn lại) → ghép trọn ngay trong request,
            # không treo, không pending oan. Trượt ô nào là None — rơi xuống đường treo.
            tham = _lama_chay(job, chi_memo=True)
            if tham is not None:
                lop = lop[:7] + tuple(tham)
                job = None
        if lop is not None:
            for a in lop:
                if isinstance(a, np.ndarray):
                    _khoa_doc(a)
        pending = lop is not None and job is not None
        with m.lock:
            if m.src is src_snap:
                m.key = key
                m.lop = lop
                m.pending = pending
                if pending:
                    # Hàng đợi THEO (Ô, KHOÁ) — xem docstring `_TramLamaLop.want`. Trần 8
                    # suất: quét núm Control Center có thể đẻ khoá mới liên hồi, đuổi suất
                    # CŨ nhất (job lỗi thời nhất) khi tràn. Trần này nay còn gánh thêm vai
                    # thứ hai: nó là thứ chặn hàng đợi níu sống các ô của phiên đã chết.
                    with _TRAM.lock:      # chiều khoá ô→trạm
                        _TRAM.want.pop(tkey, None)
                        while len(_TRAM.want) >= 8:
                            _TRAM.want.pop(next(iter(_TRAM.want)))
                        _TRAM.want[tkey] = (m, src_snap, key, lop, job)
                        if _TRAM.worker is None or not _TRAM.worker.is_alive():
                            _TRAM.worker = threading.Thread(
                                target=_lama_nen_worker,
                                name="wrinkle-lama-nen", daemon=True)
                            _TRAM.worker.start()
            # Thua đua snapshot (một render khác vừa chiếm memo — hoặc, từ PHA 3, phiên vừa
            # mất quyền giữ ô nên `OMemoPhien.clear` đã dọn `src`): không ghi, không xếp job
            # — nhưng khung NÀY vẫn thiếu LaMa nên vẫn khai pending để app xin lại. App poll
            # suông tới trần 30 s rồi thôi; cú kéo kế dựng lại job. Chấp nhận được vì cửa
            # này chỉ mở khi phiên bị nhả ô ĐÚNG trong lúc đang render trên nó.
        return lop, pending

    lop = _lop_tan_so(bgr, face, t, mc, active, box, wsub, hair, lama, kiem_huy=kiem_huy)
    if lop is not None:
        for a in lop:
            if isinstance(a, np.ndarray):
                _khoa_doc(a)
    with m.lock:
        if m.src is src_snap:
            m.key = key
            m.lop = lop
            m.pending = False
    return lop, False


def _lam_lama(p, mc, editable: np.ndarray | None, w: np.ndarray, t: EngineTuning,
              hop: tuple[int, int, int, int], can: tuple[int, int, int, int],
              lama_w: np.ndarray, lama_wl: np.ndarray) -> np.ndarray:
    """
    Trọng số trộn LỚP LaMa (H×W×1) của hộp cần-tính — ĐÚNG phép của đuôi `reduce` (ramp đọc-amount, tử số bỏ thanh
    mắt, lát hộp MỘT lần — sửa lệch hộp 19/09 cho mọi bản), tách ra (B2, 19/09 tối) để trạm vá nếp TRƯỚC màu của
    bản 4 (`va_nep_truoc_mau`) dùng CÙNG một phép với đuôi của bản 1–3: hai «sự thật» về một trọng số là đúng thứ lỗi
    lệch hộp đã dạy. Thân chép nguyên văn từ `reduce` — trùng bit (đo lại bằng chuỗi 20 công thức v1/v2/v3).
    """
    y0, y1, x0, x1 = hop
    ny0, ny1, nx0, nx1 = can
    w_ramp = (_weights(p, mc, editable, bo_qua=_LAMA_CAM_THANH)
              if any(float(getattr(p, f, 0.0)) > 0.0 for f in _LAMA_CAM_THANH) else w)[y0:y1, x0:x1]
    r = np.clip((w_ramp[ny0:ny1, nx0:nx1] / lama_wl - _LAMA_K0) / (1.0 - _LAMA_K0),
                0.0, 1.0)
    r = r * r * (3.0 - 2.0 * r)
    return (lama_w * r * float(t.wrinkle_max_reduce))[..., None]


def va_nep_truoc_mau(bgr: np.ndarray, face: Face, p, t: EngineTuning, mc,
                     editable: np.ndarray | None = None, hair: np.ndarray | None = None,
                     lama_nen: bool = False, memo: "_LopMemo | None" = None,
                     tier: tuple | None = None, kiem_huy=None) -> "np.ndarray | None":
    """
    TRẠM VÁ NẾP SÂU TRƯỚC MÀU — bản 4 (B2, 19/09 tối). Dựng lớp LaMa của giảm nếp (ô cụm Q + ô LaMa, `_lop_qua_memo`)
    trên mảnh cắt TRƯỚC màu `bgr` rồi trộn nó vào CHÍNH mảnh ấy bằng đúng trọng số của đuôi `reduce` (`_lam_lama`).
    Trả mảnh MỚI (float32) hoặc None = «không đổi một pixel» (không thanh nào bật / mọi thanh trừ mắt ≤ 50 / không ô
    LaMa nào / lớp còn treo ở nền).

    VÌ SAO TRƯỚC MÀU: ô cụm Q so byte nội dung mảnh vào. Ở bản 1–3 mảnh vào là ảnh SAU màu ⇒ mỗi nấc màu trượt ô ⇒ dựng
    lại ô LaMa (~1,2 s) + `lamaPending` + vòng đuổi; đo bản cài 2.1, rãnh cười 75: chốt màu 1 622–1 657 ms. Ảnh trước
    màu không đổi theo thanh màu ⇒ ô trạm TRÚNG ở mọi nấc màu: không suy luận nào được dùng lại khi đầu vào đã đổi, vì
    đầu vào KHÔNG đổi. Đầu vào của ô vẫn là đủ bộ: nội dung mảnh (so byte) · editable · tóc con (so byte) · tập vùng bật +
    tuning + mặt (khoá) · tầng (`tier`) — đổi bất kỳ thứ gì là trượt và dựng lại đủ.

    Bước giảm nếp SAU màu của bản 4 đi `lama=False` (chỉ phần tần-số) — không có lớp LaMa thứ hai, không job LaMa sau màu.
    Treo (`lama_nen`, preview nét): trả None NGAY + giương cờ `lama_pending` (y hệt đường treo của `reduce`), trạm nền
    `_TRAM` vá rồi tăng số-đời ⇒ lượt kế trúng ô đủ và đắp. Cổng «≤ 50» (`lama_co_tac_dung`) giữ nguyên nghĩa: công thức
    không thanh nào (trừ mắt) > 50 thì trạm KHÔNG chạy, và bản 4 ra trùng bit bản 3 (đuôi bản 3 cũng không dựng lớp).
    """
    w = _weights(p, mc, editable)
    if not np.any(w > 1e-3) or not lama_co_tac_dung(p):
        return None
    y0, y1, x0, x1 = _work_box(face, bgr.shape[:2])
    wsub = w[y0:y1, x0:x1]
    if not np.any(wsub > 1e-3):
        return None
    src = bgr if (bgr.dtype == np.float32 and bgr.flags.c_contiguous) else np.ascontiguousarray(bgr, np.float32)
    active = tuple(sorted(fld for fld in SLIDER_REGIONS if float(getattr(p, fld, 0.0)) > 0.0))
    lop, treo = _lop_qua_memo(src, face, t, mc, editable, hair, active, (y0, y1, x0, x1),
                              wsub, True, lama_nen, memo, tier, kiem_huy=kiem_huy)
    if treo:
        _TLS.lama_pending = True
    if lop is None:
        return None
    ny0, ny1, nx0, nx1, _soft0, _mid0, _lift0, lama_patch, lama_w, lama_wl = lop
    if lama_patch is None or lama_w is None or lama_wl is None:
        return None
    lam = _lam_lama(p, mc, editable, w, t, (y0, y1, x0, x1), (ny0, ny1, nx0, nx1), lama_w, lama_wl)
    ra = src.copy()
    vung = ra[y0 + ny0:y0 + ny1, x0 + nx0:x0 + nx1]
    ra[y0 + ny0:y0 + ny1, x0 + nx0:x0 + nx1] = vung * (1.0 - lam) + lama_patch * lam
    return ra


def reduce(bgr: np.ndarray, face: Face, p, t: EngineTuning, mc,
           editable: np.ndarray | None = None,
           hair: np.ndarray | None = None, lama: bool = True,
           lama_nen: bool = False, memo: "_LopMemo | None" = None,
           tier: tuple | None = None, lama_dung_cho: bool = False,
           kiem_huy=None) -> np.ndarray:
    """
    Giảm nếp nhăn theo vùng. Trả về MẢNG MỚI float32 BGR 0..1.

    `lama_dung_cho` (19/09 — CHỈ `pipeline._portrait` truyền, và chỉ cho công thức `pipeline_version` ≥ 2):
    đuôi LaMa đọc bản đồ ramp ĐÚNG CHỖ và bỏ hẳn lớp LaMa khi nó không đổi được pixel nào — xem khối
    «RAMP LaMa LỆCH HỘP» trong đuôi và `lama_co_tac_dung`. `False` (mặc định: công thức bản 1, mọi người
    gọi trực tiếp — test, bench) = đuôi của bản 1.9 TỪNG BIT, kể cả chỗ lệch.

    `lama_nen=True` (09/08/2026, chỉ PREVIEW NÉT của pipeline truyền): lượt nào phải dựng
    cụm LaMa mới thì trả ngay khung tần-số và tính LaMa ở luồng nền — xem `_lop_qua_memo`.
    Lượt đó giương cờ thread-local (`lama_pending()`) để pipeline khai meta và chặn cache
    khung; đường XUẤT/tile không truyền nên vẫn chờ đủ như cũ, sha không đổi.

    `memo`/`tier` (UNIFY PHA 3): ô cụm Q của PHIÊN gọi + nhãn tầng — chỉ `pipeline._portrait`
    truyền. Bỏ trống là ô dự bị toàn-tiến-trình, tức đúng hành vi cũ từng bit.

    Tách ảnh làm ba dải bằng hai lần Gaussian với sigma suy ra từ các tầng Frangi:

        low  = G(σ_lo)                  mảng loang, bóng đổ, hình khối khuôn mặt
        mid  = G(σ_hi) - G(σ_lo)        nếp nhăn nằm ở đây
        high = ảnh   - G(σ_hi)          lỗ chân lông, sợi tơ, grain

    rồi trả về  low + mid·(1 - k) + high  với k = ridge · vùng · `t.wrinkle_max_reduce`.

    Viết gọn lại đúng bằng  ảnh - mid·k, nên `high` KHÔNG XUẤT HIỆN trong phép tính: lớp
    tần số cao mà phép tách định nghĩa đi qua nguyên vẹn theo đúng đại số. Đo lại lớp cao của
    ẢNH RA bằng một lần G(σ_hi) nữa thì lệch đúng bằng thành phần cao tần của tích `mid·k` —
    tức là do `k` biến thiên trong không gian, không phải do dải cao bị đụng vào. Đo trên bốn
    ảnh mẫu ở preset `elderly_female`: năng lượng lỗ chân lông (độ lệch chuẩn lớp cao) giảm
    1.5%–7.8% BÊN TRONG vùng được xử lý và 0.00%–0.04% bên ngoài. Một bộ làm mờ ăn mất 30-60%
    ở cùng chỗ đó — đây là hai phạm trù khác nhau, không phải hai mức độ.

    `k` chặn cứng ở `t.wrinkle_max_reduce` (mặc định 0.95 — nâng từ 0.80 hôm **07/08** theo
    chuẩn thị trường Evoto, residual rãnh sâu của nó 0.30–0.72): xoá SẠCH nếp nhăn của người 70
    tuổi là biến họ thành người khác, không phải retouch.
    """
    out = bgr.astype(np.float32, copy=True)

    # `editable` được kẹp ngay trong `_weights` — kẹp THEO NGUỒN: phần da mặt theo analyzer,
    # phần ngoài mặt (neck) theo chính `body_region`. Xem docstring của nó.
    w = _weights(p, mc, editable)
    if not np.any(w > 1e-3):
        return out

    # Chỉ làm việc trong hộp bao khuôn mặt + cổ. Ở ảnh gốc 45 MP, khuôn mặt chiếm 5-15% diện
    # tích; lọc cả khung là ném 85% thời gian vào phông nền.
    y0, y1, x0, x1 = _work_box(face, out.shape[:2])
    sub = out[y0:y1, x0:x1]
    wsub = w[y0:y1, x0:x1]
    if not np.any(wsub > 1e-3):
        return out

    active = tuple(sorted(fld for fld in SLIDER_REGIONS if float(getattr(p, fld, 0.0)) > 0.0))

    # CỔNG «LỚP LaMa CÓ ĐỔI ĐƯỢC PIXEL NÀO KHÔNG» (19/09) — xem `lama_co_tac_dung`. Mọi thanh (trừ thanh
    # bị cấm LaMa) ≤ 50 ⇒ đuôi nhân lớp ấy với 0 ở mọi pixel, nên KHÔNG dựng nó: không ô, không suy luận,
    # không job nền, không `lamaPending`. Trùng bit với đuôi ĐÚNG CHỖ theo chứng minh ở docstring cổng. Giá trị
    # SAU cổng mới là cái vào khoá memo (`_lop_key`) — ô tần-số thuần không bao giờ bị trả cho lượt cần LaMa.
    # CHỈ khi ramp đọc đúng chỗ (`lama_dung_cho`): chứng minh «≤ 50 ⇒ r ≡ 0» của cổng dựa trên tử số và mẫu số
    # ramp CÙNG hệ toạ độ — ở đuôi bản 1.9 (lệch hộp) điều đó sai, lớp LaMa CÓ rò pixel ở thanh ≤ 50.
    if lama_dung_cho:
        lama = lama and lama_co_tac_dung(p)

    # Cụm không-đọc-amount (hộp cần-tính + soft0 + mid0 + lift0) qua MEMO — xem khối chú
    # thích `_LopMemo` trên đầu file. Kéo thanh trong CÙNG tập vùng bật là trúng ô: chỉ còn
    # `k0`/`res0`/clip phải chạy. Bật thêm vùng, kéo thanh đứng trước, đổi editable/tuning
    # hay đổi ảnh là trượt và dựng lại ĐỦ — không nội suy qua điểm 0 (đo: 4,49/255).
    lop, treo = _lop_qua_memo(bgr, face, t, mc, editable, hair, active, (y0, y1, x0, x1),
                              wsub, lama, lama_nen, memo, tier, kiem_huy=kiem_huy)
    if treo:
        # CỜ CHỨ KHÔNG PHẢI GIÁ TRỊ TRẢ VỀ: chữ ký reduce trả ảnh, mà pending là chuyện của
        # NGUYÊN lượt render (nhiều mặt = nhiều lần gọi, một mặt treo là cả khung treo) —
        # nên chỉ GIƯƠNG lên, không bao giờ hạ ở đây; pipeline hạ một lần mỗi render.
        _TLS.lama_pending = True
    if lop is None:
        # Không thể xảy ra — `wsub > 1e-3` ở trên bảo đảm `need` có pixel — nhưng nếu ai đó đổi
        # điều kiện thoát sớm thì nhánh này giữ cho lát cắt không bao giờ rỗng-âm.
        return out
    ny0, ny1, nx0, nx1, soft0, mid0, lift0, lama_patch, lama_w, lama_wl = lop

    k0 = soft0 * wsub[ny0:ny1, nx0:nx1] * float(t.wrinkle_max_reduce)

    # Ghi theo hai lớp, giữ nguyên NGỮ NGHĨA CLIP của bản cũ: bản cũ clip CẢ hộp làm việc
    # (kể cả nơi k = 0, nơi biểu thức rút gọn còn `clip(sub)`), nên ngoài hộp cần-tính vẫn
    # phải clip tại chỗ — không được bỏ, phòng khi tầng trước đưa vào giá trị ngoài 0..1.
    # `res0` phải tính XONG trước khi clip tại chỗ: công thức đọc `sub` CHƯA clip, đúng như cũ.
    res0 = np.clip(sub[ny0:ny1, nx0:nx1] - mid0 * k0[..., None] + lift0 * k0[..., None],
                   0.0, 1.0)

    # ── ĐUÔI LaMa ĐỌC-AMOUNT: blend res tần-số ↔ patch «vẽ lại da» ở RÃNH SÂU ──────────────
    # Đường cong: ratio = wsub/wl (wl = trọng số vùng per-pixel, sàn 0.2 — CHIA để ra
    # «amount thật» của pixel: trong lõi vùng ratio = amount^0.62·editable, ở dải feather
    # mask vùng KHÔNG bóp ramp nữa — đo Henry: cell marionette nằm ở màng wl 0.7 nên
    # wsub=0.7·amount không bao giờ vượt 0.651 và LaMa câm hoàn toàn), rồi
    # r = smoothstep((ratio − `_LAMA_K0`) / (1 − `_LAMA_K0`)): thanh ≤50 (ratio ≤ 0.651)
    # r = 0 — mức 50 THUẦN tần-số, giữ nguyên mọi state 50 đã đạt của SAU2; thanh 100
    # r = 1 — rãnh sâu ăn trọn LaMa (nhân trần `wrinkle_max_reduce` — cùng núm an toàn với
    # k tần-số, kéo trần về 0 là tắt cả hai đường). `editable` vẫn kẹp qua wsub (tử số).
    # Ngoài ô LaMa `lama_w` = 0 ⇒ res0·1 + patch·0 = res0 từng bit — đường tần-số nguyên vẹn.
    if lama_patch is not None and lama_w is not None and lama_wl is not None:
        # TỬ SỐ RAMP = TRỌNG SỐ CÁC THANH DA (phản biện 08/08): wsub gộp CẢ thanh mắt, mà
        # thanh mắt bị cấm LaMa — để nó vào tử số là eye=100 kích ô LaMa của má/rãnh cười
        # trong vùng chồng lấn dù thanh da gần 0 (phá hợp đồng «≤50 thuần tần-số» per-thanh).
        # Chỉ dựng bản-đồ-an-toàn khi thanh mắt thật sự bật — bằng 0 thì hai bản đồ trùng
        # nhau từng bit, khỏi trả giá dựng lại.
        #
        # CÙNG KHUNG VỚI `wsub` (sửa 19/09 — lỗi LỆCH HỘP): `_weights` trả bản đồ KHUNG ĐẦY,
        # còn `ny0:ny1, nx0:nx1` là toạ độ trong HỘP LÀM VIỆC. Bản cũ lát thẳng bản đồ khung đầy
        # bằng toạ độ hộp ⇒ tử số lấy từ chỗ lệch (y0, x0) so với mẫu số — hai «sự thật» về
        # cùng một trọng số sống ở hai khung. Đo 19/09 trên bản lát lệch: fixture test_wrinkle_box,
        # hộp bắt đầu (98, 19), cheek=50 + eye=50 ⇒ đuôi blend mở ở MỨC 50, max|Δ| 0,127 trên
        # 1 074 px so với đường tần-số (hợp đồng «≤ 50 thuần tần-số» thủng); corpus preset
        # combined (mọi thanh 45, eye bật) ffhq_31338: r = 1,0 trên 55 558 px. Thanh mắt = 0
        # thì nhánh này không chạy (tử số = `wsub`), nên mọi state MỘT thanh không đổi bit.
        #
        # MỘT CHỖ LÁT cho cả hai nhánh (phản biện 19/09): hai nhánh cùng trả bản đồ KHUNG ĐẦY
        # (`w` hoặc bản bỏ-thanh-mắt) rồi lát hộp ĐÚNG MỘT LẦN ở cuối — lỗi cũ sinh ra từ việc
        # hai nhánh trả hai khung khác nhau. `w[y0:y1, x0:x1]` chính là `wsub` từng bit.
        # TẦNG HAI (`_dao_tang_hai`) PHỤ THUỘC CỨNG vào dòng này: đảo của nó vô hại ở mức ≤ 50
        # chỉ vì r = 0 ở đây — xem khối `_VA_DEPTH_SEED`, test_wrinkle_box ca 15.
        #
        # CHÍNH SÁCH TÍCH HỢP 19/09 (hai làn cùng tìm ra lỗi này, sửa theo hai chính sách): sửa cho MỌI
        # `pipeline_version`, không chỉ bản ≥ 2. Lỗi phá chính ý định của công thức («≤ 50 thuần tần-số»),
        # nên sửa nó là GIỮ ý định cũ; giữ nguyên lỗi từng bit ở bản 1 là nuôi HAI đường mã cho MỘT trọng
        # số mãi mãi. Phiên bản chỉ bao THỨ TỰ xử lý (CORE-01b). Độ lớn trên ảnh thật: ≤ 1,4/255.
        lam = _lam_lama(p, mc, editable, w, t, (y0, y1, x0, x1), (ny0, ny1, nx0, nx1), lama_w, lama_wl)
        res0 = res0 * (1.0 - lam) + lama_patch * lam

    np.clip(sub, 0.0, 1.0, out=sub)
    sub[ny0:ny1, nx0:nx1] = res0
    return out


__all__ = ["ridge_map", "reduce", "va_nep_truoc_mau", "SLIDER_REGIONS", "lama_pending",
           "clear_lama_pending", "cho_lama_moc"]
