"""
Làm mịn da bằng TÁCH TẦN SỐ — lõi của cả app, và là chỗ phân biệt một app retouch với
một app làm mờ.

=================================================================================================
VÌ SAO TÁCH TẦN SỐ CHỨ KHÔNG PHẢI BLUR
=================================================================================================
Da người có hai thứ chồng lên nhau ở hai dải tần khác hẳn nhau:

    low-frequency   MÀU và SẮC ĐỘ  — mảng đỏ, vết thâm, loang lổ, bóng đổ mềm.  ← cần sửa
    high-frequency  KẾT CẤU        — lỗ chân lông, sợi lông tơ, vân da.          ← PHẢI GIỮ

Gaussian blur đánh vào cả hai, nên nó xoá mảng loang bằng cách xoá luôn lỗ chân lông. Đó là
"da nhựa". Tách hai lớp ra, chỉ đụng vào lớp low rồi cộng nguyên lớp high trở lại, thì mảng
loang biến mất mà lỗ chân lông còn nguyên từng cái một.

    low  = blur(bgr, r)
    high = bgr - low                    ← dao động quanh 0, có phần ÂM
    out  = smooth(low) + high

Phần âm của lớp high chính là lý do quy ước "float32, không phải uint8" ở core.py là bắt buộc:
ở uint8 mọi giá trị âm bị cắt về 0 và một nửa kết cấu da biến mất ngay ở phép trừ.

=================================================================================================
KHÔNG GIAN GAMMA — CÓ CHỦ Ý
=================================================================================================
Toàn bộ module này chạy trên `bgr` đầu vào NGUYÊN TRẠNG, tức không gian gamma (sRGB). KHÔNG
chuyển sang linear. Xem ghi chú đầu core.py: dân retouch làm frequency separation trong
Photoshop trên dữ liệu gamma-encoded, và mọi trực giác về "bán kính bao nhiêu là vừa" của họ
gắn với không gian đó. Ở linear, lớp low hành xử khác hẳn quanh vùng sáng — vùng bóng dầu trên
trán sẽ kéo lớp low lệch đi và làm mịn ra kết quả bệt.

=================================================================================================
SÁU BƯỚC, THEO ĐÚNG THỨ TỰ
=================================================================================================
    1. tách low / high theo `t.fs_radius`
    2. guided filter CHỈ trên lớp low          ← p.freq_sep × p.low_frequency
    3. ghép lại, lớp high gần như nguyên vẹn   ← p.high_frequency (mặc định 10 = gần như không đụng)
    4. bilateral nhẹ CHỈ trên lớp low          ← p.textured_smoothing (độc lập với freq_sep)
    5. một lượt làm mềm bề mặt cuối cùng       ← p.skin_softening
    6. local contrast hai bán kính             ← p.texture (nhỏ) / p.clarity (lớn)
    7. KẾT CẤU BỀ MẶT: Matte / Satin / Dewy    ← p.texture_preset × p.glossiness

Bước 6 NGƯỢC CHIỀU với năm bước trên nhưng dùng chung một engine: tăng biên độ của một dải tần
thay vì giảm. Nhờ vậy "làm mịn rồi thêm lại độ nét" không phải hai thuật toán đánh nhau, mà là
một phép cộng-trừ trên cùng một phép tách.

Bước 7 cũng dùng chung phép tách đó, nhưng làm việc trên PHẢN XẠ GƯƠNG chứ không trên dải tần —
xem `surface()`. Nó đứng cuối vì nó là "lớp sơn hoàn thiện": mọi bước trước lo phần da THẬT
(khuyết điểm, sắc độ, khối), bước này chỉ quyết định bề mặt đó phản xạ ánh sáng ra sao.

MỌI bước blend qua `mc.skin` và nhân `mc.protect` — không phép nào được chạm vào mống mắt,
môi, lông mày hay phông nền.
"""

from __future__ import annotations

import hashlib

import cv2
import numpy as np

from .core import bipolar, blend, blur, guided, norm, px
from .landmarks import Face
from .masks import MaskCache, crop_box
from .params import SkinParams
from .tuning import EngineTuning

__all__ = ["smooth_skin", "local_contrast", "surface", "split", "high_energy"]

# -------------------------------------------------------------------------------------------
# Hằng số thuật toán CHƯA có trong tuning.py
# -------------------------------------------------------------------------------------------
# Đọc qua `_tk()`: nếu EngineTuning đã có trường cùng tên thì lấy từ đó, không thì dùng giá trị
# dưới đây. Nhờ vậy khi các núm này được thêm vào tuning.py, module này tự dùng ngay mà không
# phải sửa một dòng nào — và trong lúc chờ thì các con số vẫn nằm gọn MỘT CHỖ, có tên, có đơn vị,
# chứ không rải rác trong thân hàm.
#
# Báo cáo đã nêu danh sách này để thêm vào EngineTuning (group "Tách tần số").

_PENDING: dict[str, float] = {
    # --- ghép lại lớp high ---
    "fs_high_max":        0.35,   # mức giảm biên độ lớp high TỐI ĐA khi p.high_frequency = 100.
                                  # Chặn ở 0.35 vì đây là núm duy nhất có thể xoá lỗ chân lông.
    "fs_high_gamma":      2.0,    # số mũ của đường cong p.high_frequency. PHI TUYẾN CÓ CHỦ Ý:
                                  # ở gamma 1.0 thì mặc định Evoto (high=10) đã ăn 10% dải cao và
                                  # đo được năng lượng kết cấu tụt xuống 94.5% — dưới ngưỡng
                                  # nghiệm thu. Ở gamma 2.0, high=10 chỉ ăn 1%, còn high=100 vẫn
                                  # ăn đủ 100% trần `fs_high_max`. Nửa dưới của thanh trượt trở
                                  # thành vùng an toàn, nửa trên vẫn đủ mạnh.
    "fs_low_neutral":     50.0,   # giá trị p.low_frequency coi là TRUNG TÍNH (×1.0). Mặc định
                                  # Evoto là 50, nên 50 → ×1, 100 → ×2, 0 → ×0.

    # --- textured smoothing (bilateral trên lớp low) ---
    "fs_bilateral_radius": 0.090,  # ipd. PHẢI lớn hơn hẳn `fs_radius` (0.045): lớp low đã được
                                   # làm phẳng ở đúng bán kính đó rồi, nên bilateral bán kính
                                   # tương đương gần như không đổi gì. Đo trên ảnh mẫu: ở 0.030
                                   # slider kéo hết cỡ chỉ đổi 0.19/255, ở 0.090 đổi 0.73/255.
    "fs_bilateral_sigma":  0.055,  # đơn vị bằng thang ảnh 0..1
    "fs_bilateral_work":   10.0,   # đường kính bilateral MONG MUỐN sau khi thu nhỏ, tính bằng px.
                                   # Chi phí bilateral tăng theo d², nên chạy ở full-res mất 284ms
                                   # trên proxy và sẽ thành vài giây ở 5464px. Xem `_bilateral_low`.
    "fs_textured_max":     0.85,

    # --- skin softening (làm mềm bề mặt, guided eps lớn) ---
    "fs_soften_radius":   0.055,  # ipd
    "fs_soften_eps":      0.010,  # eps LỚN hơn fs_guided_eps: cố ý làm mềm cả vi tương phản
    "fs_soften_max":      0.55,

    # --- local contrast (ngược chiều) ---
    "fs_texture_radius":  0.010,  # ipd — dải tần CAO, ăn vào lỗ chân lông và vân da
    "fs_texture_gain":    0.90,
    "fs_clarity_radius":  0.060,  # ipd — dải tần THẤP-TRUNG, ăn vào khối và độ "dày" của da
    "fs_clarity_eps":     0.008,  # clarity dùng guided làm nền để không sinh quầng sáng ở biên
    "fs_clarity_gain":    0.55,

    # --- kết cấu bề mặt: Matte / Satin / Dewy (xem `surface`) ---
    "surf_field_smooth":  0.40,   # × fs_radius. Bán kính làm mượt TRƯỜNG SỬA trước khi cộng/trừ.
                                  # Cùng lý do như `shine_field_smooth` bên skintone.py: trường
                                  # sửa phải chỉ chứa tần số thấp, nếu không phép trừ sẽ bào mất
                                  # lỗ chân lông ở đúng chỗ vừa xử lý. 0.40 × 0.045 = 0.018 ipd,
                                  # trùng khoảng với 0.35 × 0.050 = 0.0175 ipd của skintone.
    "surf_broad_radius":  0.300,  # ipd — ranh giới giữa lobe RỘNG và lobe HẸP của phản xạ gương.
                                  # ĐO RA chứ không đoán. Bản đầu tôi để 0.100 vì "lớn hơn hẳn
                                  # fs_radius 0.045 là đủ", và sai: quét bán kính trên bốn ảnh
                                  # mẫu cho biên độ lobe hẹp chỉ 0.8–2.3/255 ở 0.10, tức gần như
                                  # KHÔNG CÓ lõi hẹp để làm việc — hậu quả là Satin và Dewy chỉ
                                  # lệch nhau 2.0/255 (dưới ngưỡng mắt thấy). Ở 0.30 con số đó
                                  # là 5.5–6.8/255 và hai bề mặt tách hẳn ra.
                                  #
                                  # ĐƠN VỊ: đây là KÍCH THƯỚC CỬA SỔ Gaussian (`px()` trả về cỡ
                                  # kernel, không phải bán kính — cùng quy ước với `fs_radius`,
                                  # xem `_gr()` để biết chỗ hai thứ đó khác nhau). 0.30 IPD ≈
                                  # 19 mm bề ngang trên mặt người (IPD ≈ 63 mm) — đúng cỡ một
                                  # facet: sống mũi, một gò má, cằm. Lớn hơn nữa thì "lobe rộng"
                                  # thoái hoá thành độ sáng chung của cả khuôn mặt, và bề mặt
                                  # biến thành một thanh exposure trá hình.
                                  #
                                  # CẢNH BÁO VỀ TÍNH TỔNG QUÁT: cả bốn ảnh mẫu dùng softbox lớn,
                                  # nên phản xạ gương rất toè. Đèn nhỏ / đèn trần / nắng gắt cho
                                  # đốm sáng nhỏ hơn nhiều, và khi đó phần lớn năng lượng rơi vào
                                  # nhánh "hẹp" — Dewy sẽ mạnh hơn và Matte sẽ nén gọn hơn so với
                                  # ở đây. Đó là hành vi ĐÚNG (đốm gắt thì đáng xử lý gắt), nhưng
                                  # nếu về sau thấy Dewy quá tay dưới nắng thì đây là núm phải
                                  # xem, không phải các hệ số trong `_SURFACES`.
    "surf_base_pct":      60.0,   # % — phân vị coi là "da khuếch tán". Lấy trên ĐỘ SÁNG ĐÃ TRỪ
                                  # NỀN CỤC BỘ (`rel`, xem `_diffuse_base`), không trên độ sáng
                                  # thô. Cùng con số với `shine_base_pct` vì cùng câu hỏi vật lý.
    "surf_top_pct":       98.0,   # % — phân vị coi là "đỉnh phản xạ gương của CHÍNH ảnh này",
                                  # cũng trên `rel`. Hiệu (top − base) là BIÊN ĐỘ ĐO ĐƯỢC, và từ
                                  # nay nó là ĐƠN VỊ của hai hệ số `broad`/`tight` trong
                                  # `_SURFACES` — xem `_surface_inplace` bước 5.
    "surf_gloss_span":    0.75,   # biên độ của thanh Glossiness quanh mức danh định của preset.
    "surf_base_radius":   1.20,   # ipd — bán kính của TRƯỜNG DA KHUẾCH TÁN cục bộ, tức "mức da
                                  # bình thường Ở CHỖ NÀY". Không phải một con số thẩm mỹ; nó bị
                                  # kẹp giữa hai thang ĐÃ ĐO trong chính file này:
                                  #   · phải lớn hơn HẲN lobe phản xạ (`surf_broad_radius` 0.30
                                  #     ipd), nếu không thì chính đốm sáng kéo nền lên và bước
                                  #     này tự triệt tiêu. 1.20 = 4×.
                                  #   · phải nhỏ hơn HẲN bề ngang khuôn mặt (≈ 2.5 ipd), nếu
                                  #     không thì nó không bám nổi ánh sáng chia đôi mặt và ta
                                  #     quay lại đúng lỗi cũ.
                                  # Quét trên bốn ảnh mẫu (tỉ số p99|Δ| nửa sáng, chia đôi/đều —
                                  # 1.00 là miễn nhiễm hoàn toàn):
                                  #     0.60 → 1.33   0.90 → 1.38   1.20 → 1.36
                                  #     1.60 → 1.61   2.40 → 2.02   4.00 → 3.12 (≈ nền TOÀN CỤC)
                                  # còn biên độ Matte thì tăng theo bán kính (8.6 → 15.0 /255).
                                  # 1.20 là chỗ tỉ số còn ≤ 1.36 mà vẫn giữ 12.9/15.0 = 86%
                                  # biên độ của nền toàn cục.
    "surf_head_pct":      98.0,   # % — phân vị BIÊN ĐỘ KẾT CẤU giữ lại làm khoảng dự phòng dưới
                                  # trắng. Thay cho hằng số `surf_headroom` = 0.88 cũ: khoảng
                                  # trống giờ là (1 − vmax) − tex với `tex` ĐO TRÊN ẢNH NÀY, chứ
                                  # không phải 88% của một con số. Vì sao 98: đo tỉ lệ pixel da
                                  # chạm trần sau Dewy, so với TRƯỚC khi chạy (bốn ảnh mẫu):
                                  #     dự phòng tắt → +1.50 điểm %   p90 → +0.53
                                  #     p98          → +0.05          p99.5 → −0.08
                                  # 98 là phân vị thấp nhất giữ mức tăng dưới 0.1 điểm %. Thấp
                                  # hơn là Dewy lại đốt vùng sáng như bản cũ; cao hơn chỉ đổi
                                  # thêm 25% biên độ lấy 0.13 điểm % không ai thấy.
    "surf_field_ipd":    320.0,   # IPD của LƯỚI LÀM VIỆC khi tính trường sửa. Xem `_work_scale`.
    "surf_smooth_radius": 0.060,  # ipd — bán kính của thành phần LÀM ĐỀU KHUẾCH TÁN (trục
                                  # `smooth` trong `_SURFACES`). Trùng `fs_clarity_radius` CÓ
                                  # CHỦ Ý: đây chính là phép negative-clarity mà `_contrast_core`
                                  # đã kiểm chứng, chỉ khác chỗ gọi — nó nhắm dải "gợn sắc độ"
                                  # 0.045–0.12 IPD, tức mảng loang trên má/trán làm da đọc ra
                                  # "sần" dù lỗ chân lông không liên quan.
    "surf_smooth_eps":    0.008,  # cùng số với `fs_clarity_eps`, cùng lý do: guided chứ không
                                  # phải Gaussian để không sinh quầng dọc chân tóc và cạnh hàm.
    # Hai núm dưới đây DÙNG CHUNG với `skintone.py` — cố ý trùng tên để Control Center chỉnh
    # một lần là cả hai module cùng đổi. Chúng mô tả một sự thật vật lý ("phản xạ gương thì
    # nhạt màu vì ánh sáng chưa đi qua lớp melanin"), không phải sở thích của riêng bước nào.
    # Ghi lại ở đây chỉ để `_tk` còn giá trị lùi khi ai đó truyền vào một EngineTuning rút gọn.
    "shine_sat_lo":       0.72,   # × trung vị bão hoà vùng da — dưới mức này là gương thuần
    "shine_sat_hi":       1.02,   # × trung vị bão hoà vùng da — trên mức này là da khuếch tán

    # --- hiệu năng ---
    "fs_crop_pad":        0.55,   # ipd — nới quanh khuôn mặt trước khi xử lý. PHẢI lớn hơn hẳn
                                  # bán kính lọc lớn nhất (fs_bilateral_radius 0.09) cộng độ mềm
                                  # biên mask, nếu không thì biên ảnh cắt sẽ lộ ra trên má.
}


# -------------------------------------------------------------------------------------------
# BỐN BỀ MẶT — bảng duy nhất định nghĩa chúng khác nhau ở chỗ nào
# -------------------------------------------------------------------------------------------
# Ba trục THẬT, và chỉ ba trục này (xem docstring của `surface` để biết vì sao):
#
#   broad      hệ số cho LOBE RỘNG của phản xạ gương  (âm = nén, dương = thêm)
#   tight      hệ số cho LÕI HẸP của phản xạ gương    (âm = nén, dương = thêm)
#   hf         nhân biên độ dải HIGH (vi kết cấu) TRONG vùng có phản xạ gương
#   sat_relax  nới lỏng điều kiện "bão hoà thấp": 0 = khắt khe, 1 = bỏ qua hẳn
#   gloss_dir  chiều mà thanh Glossiness kéo. LUÔN LUÔN: kéo lên = bóng hơn.
#   smooth     LÀM ĐỀU KHUẾCH TÁN — phần trăm gợn sắc độ TRUNG TẦN (0.045–0.12 IPD) được kéo
#              về nền guided, trên TOÀN vùng da chứ không riêng vùng có phản xạ gương.
#
# Trục `smooth` có sau ba trục kia, và có vì một số đo chứ không vì một ý thích: phản hồi của
# chủ app là "Surface chưa tạo được cảm giác da mịn", và đo per-vùng/per-tầng trên ba ảnh mẫu
# xác nhận đúng điều đó — cả ba bề mặt cho p50|Δ| = 0.00/255 ở MỌI vùng, MỌI dải tần (pixel
# trung vị của má không được đụng tới), trong khi freq_sep = 45 — thứ người dùng gọi là "mịn" —
# cho p50 dải trung 0.16–0.20/255 ĐỀU trên má/trán/tzone. Ba trục phản xạ gương chỉ chạm vài
# phần trăm pixel sáng nhất; "cảm giác mịn" nằm ở dải trung của phần da KHUẾCH TÁN, nơi cả ba
# trục đó không với tới theo đúng định nghĩa của chúng.
#
# Về vật lý, lớp phủ nào cũng TÁN ánh sáng ngang bề mặt: hạt phấn tán mạnh nhất (matte), lụa
# tán vừa (satin), màng nước trong suốt tán ít nhất (dewy) — nên gợn sắc độ trung tần mờ đi
# trên TOÀN vùng phủ, không riêng chỗ bóng. Đó là lý do trục này gate theo mask DA thay vì theo
# trường `w`, và là lý do matte > satin > dewy.
#
# Thành phần này đi qua đúng `blur(d, fs_radius)` ở cuối `_surface_inplace`, nên theo định nghĩa
# nó KHÔNG THỂ chạm dải lỗ chân lông — lời hứa ">95% năng lượng dải cao" không đổi một bit.
#
# ĐƠN VỊ của `broad` và `tight`: LẦN `span`, tức lần BIÊN ĐỘ PHẢN XẠ GƯƠNG ĐO ĐƯỢC của chính ảnh
# đang xử lý (phân vị `surf_top_pct` trừ `surf_base_pct`, trên độ sáng đã trừ nền cục bộ). Đây
# không phải chi tiết trình bày — trước đây chúng nhân vào một trường KHÔNG chặn trên, nên biên
# độ thật phụ thuộc vào việc ảnh có bao nhiêu pixel đã cháy, và bảng này không nói lên điều gì
# kiểm chứng được. Giờ đo được: |d| ở phân vị 99.5 trong da bằng 0.56–1.40 × span trên bốn ảnh
# mẫu, và tỉ số đó KHÔNG ĐỔI khi hạ phơi sáng ×0.85/×0.70/×0.55 (xem `surface`).
#
# `broad` và `tight` KHÁC DẤU nhau ở Satin — đó chính là thứ làm nó không phải "Matte yếu".
# Nó lấy ánh sáng ở lõi hẹp rồi trả lại thành một mảng sáng rộng: cùng lượng ánh sáng, phân bố
# lại trên một lobe rộng hơn. Đó đúng là định nghĩa vật lý của một bề mặt satin.
_SURFACES: dict[str, dict[str, float]] = {
    "matte": {
        # PHẤN PHỦ. Hạt phấn tán ánh sáng theo mọi hướng nên lõi hẹp biến mất trước, lobe rộng
        # chỉ mờ đi. Nén lõi mạnh hơn lobe (1.20 so với 0.60) chứ không nén đều — nén đều chỉ
        # là hạ sáng, và hạ sáng thì `skintone.reduce_shine` đã làm rồi.
        #
        # hf > 1: bỏ lớp phản xạ gương đi thì lỗ chân lông nằm dưới nó lộ ra. Đây là điều XẢY
        # RA THẬT khi phủ phấn — kết cấu đọc RÕ HƠN chứ không mờ đi. Nên Matte LÀM TĂNG năng
        # lượng dải cao, không tiêu vào ngân sách 98.5–99.1% mà repo này đã giành được.
        "broad": -0.60, "tight": -1.20, "hf": 1.08, "sat_relax": 0.00, "gloss_dir": -1.0,
        "smooth": 0.50,
    },
    "satin": {
        # LỤA. Lõi hẹp hạ xuống, phần lớn trả lại thành ánh sáng rộng và mềm. Kết cấu KHÔNG bị
        # đụng tới (hf = 1.00 chằn chặn), vì satin là chuyện phân bố ánh sáng chứ không phải
        # chuyện bề mặt nhẵn hay nhám.
        # `tight` ÂM HƠN cả Matte, và điều đó KHÔNG mâu thuẫn: ở Matte cả hai số cùng âm nên đốm
        # sáng biến mất; ở đây `broad` dương kéo ngược lại, nên hiệu ứng tổng là lõi hạ xuống
        # còn VAI của đốm sáng nống lên — tức là lobe TOÈ RA. Không so hai hệ số này rời nhau
        # được, chỉ so được tổng của cặp.
        #
        # Đo lại trên bốn ảnh mẫu sau đợt sửa này (ΔL* trong vùng da, preset "female"), và đây
        # là chữ ký phân biệt ba bề mặt rõ nhất:
        #     Matte  p01 −3.6…−5.3 L*, p99 +0.000        — CHỈ hạ, không nâng chỗ nào
        #     Satin  p01 −2.2…−3.9 L*, p99 +0.78…+1.29   — HAI CHIỀU: lõi xuống, vai lên
        #     Dewy   p01 −0.04…0.00,   p99 +3.03…+3.41   — CHỈ nâng (−0.04 L* là số hạng `hf`,
        #                                                   dưới ngưỡng nhìn thấy)
        # Chỉ Satin có cả hai dấu ĐÁNG KỂ. Đó là bằng chứng số cho việc nó phân bố lại ánh sáng
        # chứ không phải là "Matte yếu" hay "Dewy yếu".
        "broad": +0.80, "tight": -2.40, "hf": 1.00, "sat_relax": 0.25, "gloss_dir": +1.0,
        "smooth": 0.35,
    },
    "dewy": {
        # MÀNG ẨM. Nước/dầu tạo mặt phân cách nhẵn → lobe phản xạ HẸP LẠI và SÁNG LÊN. Nên lõi
        # hẹp được nhân mạnh (+2.10) còn lobe rộng gần như giữ nguyên (+0.30): sáng hơn nhưng
        # vẫn là những đốm sáng CÓ HÌNH, không phải một mảng bóng loang khắp mặt.
        #
        # hf < 1, và chỉ 0.97, vì đây là hướng nguy hiểm duy nhất trong bảng — hướng "xoá lỗ
        # chân lông". Màng nước lấp đầy vi địa hình nên vi tương phản giảm thật, nhưng mức giảm
        # khoá ở 3% biên độ VÀ chỉ trong vùng có phản xạ gương. Đo lại sau đợt sửa: tổng năng
        # lượng dải cao của cả vùng da còn 99.47–99.77% so với 'none', tức mất nhiều nhất
        # 0.53%. Ngân sách 98.5–99.1% mà repo này giành được vẫn còn nguyên.
        "broad": +0.30, "tight": +2.80, "hf": 0.97, "sat_relax": 0.45, "gloss_dir": +1.0,
        "smooth": 0.20,
    },
}


#: Số điểm lấy mẫu MONG MUỐN khi ước lượng phân vị vùng da trong `surface`.
#
# Đây là một hằng số THỐNG KÊ, không phải một hằng số hiệu chỉnh theo ảnh — nó không nói gì về
# da, ánh sáng hay khuôn mặt, chỉ nói "bao nhiêu mẫu là đủ để một phân vị hết run". Sai số chuẩn
# của phân vị 60 ở n = 200 000 là dưới 0.2% của một độ lệch chuẩn; lấy thêm mẫu không đổi được
# chữ số nào mà chỉ tốn thời gian. Nó KHÔNG nằm trong `_PENDING` vì không có gì để người dùng
# chỉnh: đổi nó chỉ đổi thời gian chạy.
_SAMPLE_TARGET = 200_000


def _tk(t: EngineTuning, name: str) -> float:
    """Lấy một núm thuật toán, ưu tiên EngineTuning rồi mới đến bảng `_PENDING`."""
    v = getattr(t, name, None)
    return float(v) if v is not None else _PENDING[name]


def _gr(ipd: float, k: float) -> int:
    """
    Bán kính CỬA SỔ cho `core.guided`, đổi từ hệ số theo-IPD.

    `px()` trả về KÍCH THƯỚC kernel (lẻ, dùng cho Gaussian), còn guided filter nhận BÁN KÍNH
    và tự dựng cửa sổ 2r+1. Lẫn hai thứ này là làm mịn ở gấp đôi bán kính mong muốn.
    """
    return max(1, px(ipd, k) // 2)


def _m3(mask: np.ndarray) -> np.ndarray:
    return mask if mask.ndim == 3 else mask[..., None]


def _bilateral_low(low: np.ndarray, ipd: float, t: EngineTuning) -> np.ndarray:
    """
    Bilateral bán kính lớn trên lớp low — tính ở độ phân giải thu nhỏ, rồi CHỞ PHẦN CHÊNH LỆCH
    về full-res.

    Vì sao không chạy thẳng ở full-res: chi phí bilateral tăng theo d², và d phải theo IPD.
    Đo trên proxy 1600px (IPD 331): d = 31px mất 284 ms. Ở ảnh gốc 5464px thì d ≈ 100px và
    thời gian thành hàng giây — cho MỘT thanh trượt.

    Vì sao chở phần chênh lệch chứ không chở kết quả: thu nhỏ rồi phóng to lại tự nó đã là một
    phép làm mờ, và nếu trả về ảnh đã phóng to thì phần lớn "hiệu ứng" đo được thật ra là nhiễu
    của phép resize chứ không phải của bilateral — làm mất chi tiết mà không ai yêu cầu. Lấy
    `bilateral(nhỏ) - nhỏ` rồi phóng to phần hiệu đó và cộng vào `low` gốc thì sai số resize tự
    triệt tiêu, chỉ còn đúng thứ bilateral thật sự thay đổi. Đo được: lệch 0.097/255 so với bản
    full-res, trong khi nhanh hơn 22 lần (284 ms → 13 ms).

    HẠN CHẾ ĐÃ BIẾT: lưới thu nhỏ neo theo GÓC TRÁI TRÊN của mảng truyền vào, nên xử lý trong
    hộp cắt và xử lý toàn khung cho kết quả lệch nhau chút ít — đo trên bốn ảnh mẫu: trung bình
    0.009/255, đỉnh 4.4/255 ở vài pixel đơn lẻ có gradient mạnh. Đây là bước DUY NHẤT trong
    module không bất biến với phép cắt. Không ảnh hưởng thực tế vì với cùng một khuôn mặt và
    cùng độ phân giải thì pipeline luôn dùng cùng một hộp cắt, nhưng cần biết trước khi ai đó
    đi tìm nguyên nhân một chênh lệch 0.01 mức.
    """
    d = max(3, px(ipd, _tk(t, "fs_bilateral_radius")))
    sigma = _tk(t, "fs_bilateral_sigma")
    h, w = low.shape[:2]

    s = max(1, int(round(d / max(3.0, _tk(t, "fs_bilateral_work")))))
    small = cv2.resize(low, (max(8, w // s), max(8, h // s)),
                       interpolation=cv2.INTER_AREA) if s > 1 else low
    ds = max(3, int(round(d / s)))
    delta = cv2.bilateralFilter(np.ascontiguousarray(small), ds, sigma, ds / 2.0,
                                borderType=cv2.BORDER_REPLICATE) - small
    if s > 1:
        delta = cv2.resize(delta, (w, h), interpolation=cv2.INTER_CUBIC)
    return low + delta


def _face_mask(mc: MaskCache, editable: np.ndarray | None = None) -> np.ndarray:
    """
    Mask nền của MỌI bước: da × bảo vệ.

    `mc.skin` đã nhân `protect` một lần rồi; nhân lại là vô hại (mask bảo vệ là 0/1, phần
    feather nhân hai lần chỉ làm biên mềm hơn một chút) nhưng viết ra để ràng buộc "không phép
    nào được chạm vào mống mắt" nằm ngay trong code chứ không nằm trong trí nhớ người đọc.
    """
    base = np.clip(mc.skin * mc.protect, 0.0, 1.0).astype(np.float32)
    if editable is not None:
        base = np.minimum(base, np.asarray(editable, np.float32))
    return base


def _crop(shape, face: Face, t: EngineTuning, m: np.ndarray):
    """
    Hộp cắt quanh mặt, HOẶC None nếu cắt không an toàn.

    Mọi phép trong module này đều CỤC BỘ với bán kính ≤ 0.09 IPD, còn hộp cắt nới 0.55 IPD —
    nên xử lý trong hộp cho kết quả giống hệt xử lý toàn khung (đo được: max|lệch| = 0 ở mọi
    bước trừ `_bilateral_low`, xem ghi chú ở đó).

    Lợi ích tỉ lệ nghịch với độ chật của khung. Ảnh mẫu là chân dung cắt sát nên hộp chiếm
    27–100% khung và chỉ nhanh hơn 1.5× (4.8 s → 3.3 s ở 19.7 MP); ảnh chụp cả người hoặc chụp
    nhóm thì khuôn mặt chỉ chiếm vài phần trăm và tỉ lệ đó thành hàng chục lần.

    Trả None khi mask da còn giá trị khác 0 ở ngoài hộp — trường hợp đó không nên xảy ra, nhưng
    nếu xảy ra (mask lạ do người gọi truyền vào) thì thà chạy chậm còn hơn cắt cụt hiệu ứng.
    """
    sl = crop_box(shape, face, _tk(t, "fs_crop_pad"))
    outside = float(m.sum()) - float(m[sl].sum())
    return sl if outside <= 1e-3 else None


def _smoothstep(x: np.ndarray, e0: float, e1: float) -> np.ndarray:
    """
    Chuyển tiếp mềm giữa hai ngưỡng. `e1` được phép NHỎ HƠN `e0` để ra đường giảm dần.

    Ngưỡng cứng trên một bề mặt trơn để lại đường biên nhìn thấy được ngay cả khi hiệu ứng rất
    nhẹ — mắt người bắt đạo hàm bậc nhất đứt quãng nhạy hơn nhiều so với bắt độ lệch tuyệt đối.
    """
    d = e1 - e0
    if abs(d) < 1e-9:
        return (x >= e0).astype(np.float32)
    s = ((x - e0) / d).astype(np.float32, copy=False)
    np.clip(s, 0.0, 1.0, out=s)
    tail = 3.0 - 2.0 * s                # phải tính TRƯỚC khi `s` bị bình phương tại chỗ
    s *= s
    s *= tail
    return s


def _selector(weights: np.ndarray) -> np.ndarray:
    """
    Mask nhị phân chọn ra vùng lấy mẫu — nguồn của MỌI ngưỡng trong `surface`.

    Lấy theo mask cứng (w > 0.5), chỉ nới xuống 0.05 khi mẫu quá ít (mặt rất nhỏ trong khung,
    hoặc mask da mềm gần hết). Không dùng phân vị có TRỌNG SỐ: nó phải sắp xếp cả mảng kèm mảng
    trọng số song song, đắt hơn nhiều lần trong khi rìa mềm của mask da chỉ chiếm vài phần trăm
    diện tích và nằm đối xứng quanh phân bố — chênh lệch đo được dưới 0.2 L*.

    Trả về MASK chứ không trả về giá trị đã lọc, để hai đại lượng cần lấy mẫu (độ sáng và bão
    hoà) dùng chung đúng một tập pixel. Lấy mẫu lệch tập giữa hai đại lượng là cách âm thầm để
    ngưỡng độ sáng và ngưỡng bão hoà nói về hai vùng da khác nhau.
    """
    sel = weights > 0.5
    if int(np.count_nonzero(sel)) < 64:
        sel = weights > 0.05
    return sel


def _surface_key(p: SkinParams) -> str | None:
    """
    Tên bề mặt đã chuẩn hoá, hoặc None nếu KHÔNG phải áp gì cả.

    None ở đây có nghĩa chặt: `'none'`, chuỗi rỗng, `None`, hay bất kỳ chuỗi lạ nào đến từ một
    preset cũ / một file dự án của phiên bản sau — tất cả đều rơi về "không đụng một pixel nào".
    Đó là điều kiện làm cho lời hứa "'none' giống ảnh vào TỪNG BIT" đúng vô điều kiện, chứ
    không chỉ đúng với đúng bốn chữ đã liệt kê.
    """
    k = getattr(p, "texture_preset", None)
    if not isinstance(k, str):
        return None
    k = k.strip().lower()
    return k if k in _SURFACES else None


def _gloss_scale(p: SkinParams, cfg: dict, t: EngineTuning) -> float:
    """
    Hệ số nhân mà thanh Glossiness áp lên mức danh định của preset.

    QUY ƯỚC MỘT CHIỀU, không có ngoại lệ: KÉO LÊN LÀ BÓNG HƠN, với cả ba bề mặt. Trên Dewy và
    Satin nghĩa là mạnh tay hơn; trên Matte nghĩa là bớt lì đi. Nhờ vậy thanh trượt luôn có
    đúng MỘT nghĩa cho người dùng, thay vì đảo chiều tuỳ nút nào đang bật.

    Không cho phép ĐỔI DẤU: Matte kéo hết cỡ vẫn là Matte (yếu), không lật thành Dewy. Nút
    quyết định LOẠI bề mặt, thanh trượt chỉ quyết định LIỀU. Trộn hai vai đó là cách chắc chắn
    để người dùng không đoán được nút mình vừa bấm sẽ làm gì.
    """
    g = bipolar(getattr(p, "glossiness", 0.0))
    s = 1.0 + cfg["gloss_dir"] * g * _tk(t, "surf_gloss_span")
    return float(np.clip(s, 0.15, 1.90))


# -------------------------------------------------------------------------------------------
# Hàm public
# -------------------------------------------------------------------------------------------


def smooth_skin(bgr: np.ndarray, face: Face, p: SkinParams, t: EngineTuning,
                mc: MaskCache, editable: np.ndarray | None = None) -> np.ndarray:
    """
    Làm mịn da bằng tách tần số, cộng các bước phụ trợ của `SkinParams`.

    Trả về MẢNG MỚI float32 BGR 0..1. Không sửa `bgr` tại chỗ.

    Điều kiện đúng-sai quan trọng nhất của hàm này: với `p.freq_sep = 45` (mặc định nữ) và
    `p.high_frequency = 10` (mặc định Evoto), NĂNG LƯỢNG LỚP HIGH-FREQUENCY trong vùng da phải
    còn > 95%. Thấp hơn nghĩa là đang làm mờ kết cấu, và đó là lỗi nặng nhất module này có thể
    mắc — nặng hơn cả việc làm mịn quá tay, vì làm mịn quá tay còn kéo slider xuống được, còn
    lỗ chân lông đã mất thì không có cách nào lấy lại.
    """
    if (norm(p.freq_sep) <= 0 and norm(p.textured_smoothing) <= 0
            and norm(p.skin_softening) <= 0):
        return np.ascontiguousarray(bgr, dtype=np.float32).copy()

    src = np.ascontiguousarray(bgr, dtype=np.float32)
    m = _face_mask(mc, editable)

    sl = _crop(src.shape[:2], face, t, m)
    if sl is None:
        return _smooth_core(src, m, face.ipd, p, t, mc._cache)

    out = src.copy()
    out[sl] = _smooth_core(src[sl], m[sl], face.ipd, p, t, mc._cache)
    return out


def _smoothing_basis(src: np.ndarray, ipd: float, p: SkinParams,
                     t: EngineTuning, memo: dict | None):
    """Exact source-derived bands, owned/budgeted by the existing face MaskCache.

    One entry, at most 24 MiB (three <=8 MiB arrays); export-size crops never persist.
    Hash every source byte, not sparse pixels or object identity: edits may reuse buffers.
    Mask and high-frequency/softening amounts act only after these bands are constructed.
    """
    amt = norm(p.freq_sep)
    ts = norm(p.textured_smoothing)
    key = None
    if memo is not None and src.nbytes <= 8 * 1024 * 1024:
        key = (src.shape, src.dtype.str, float(ipd), amt, norm(p.low_frequency), ts > 0,
               float(t.fs_radius), float(t.fs_guided_eps),
               tuple(_tk(t, n) for n in ('fs_low_neutral', 'fs_bilateral_radius',
                                        'fs_bilateral_sigma', 'fs_bilateral_work')),
               hashlib.blake2b(memoryview(src).cast('B'), digest_size=16).digest())
        hit = memo.get('freqsep:basis')
        if hit is not None and hit[0] == key:
            return hit[1]
    # ── 1. TÁCH TẦN SỐ ───────────────────────────────────────────────────────────────────
    # Làm ở KHÔNG GIAN GAMMA, tức trên `src` nguyên trạng. Xem docstring đầu file.
    r_fs = px(ipd, t.fs_radius)
    low = blur(src, r_fs)
    high = src - low                     # có phần âm — đây là toàn bộ kết cấu da

    # ── 2. LÀM MỊN CHỈ LỚP LOW ───────────────────────────────────────────────────────────
    # Guided filter chứ không phải Gaussian: lớp low vẫn còn biên thật (viền mũi, mép môi,
    # ranh giới tóc). Gaussian sẽ kéo màu tóc loang sang má; guided bám biên nên không.
    neutral = max(1e-6, _tk(t, "fs_low_neutral"))
    s_low = float(np.clip(amt * (norm(p.low_frequency) * 100.0 / neutral), 0.0, 1.0))
    if s_low > 0:
        low_s = guided(low, low, _gr(ipd, t.fs_radius), t.fs_guided_eps)
        # GIỚI HẠN PHẦN SỬA VỀ ĐÚNG DẢI LOW trước khi cộng vào.
        # `core.guided` dựng trên boxFilter, và box filter có đáp ứng tần số rất xấu: nó rò một
        # phần năng lượng ngược lên dải cao. Đo được trên bốn ảnh mẫu: chỉ riêng bước này đã ăn
        # mất 1.6–2.9% kết cấu da, dù về mặt ý đồ nó KHÔNG ĐƯỢC PHÉP chạm vào dải cao chút nào.
        # Cho phần sửa `delta` đi qua đúng bộ lọc đã dùng để tách là ép nó nằm gọn trong dải low.
        # Không mất gì về hiệu quả: `delta` vốn là tín hiệu loang lổ tần thấp, và ở sát biên nó
        # gần bằng 0 (đó chính là chỗ guided filter bám biên), nên làm mượt nó không kéo màu
        # loang qua biên.
        delta = blur(low_s - low, r_fs)
        low = low + delta * s_low

    bil = _bilateral_low(low, ipd, t) if ts > 0 else None
    bands = (low, high, bil)
    if key is not None:
        for band in bands:
            if band is not None:
                band.flags.writeable = False
        memo['freqsep:basis'] = (key, bands)
    elif memo is not None:
        memo.pop('freqsep:basis', None)
    return bands


def _smooth_core(src: np.ndarray, m: np.ndarray, ipd: float, p: SkinParams,
                 t: EngineTuning, memo: dict | None = None) -> np.ndarray:
    """Sáu bước của `smooth_skin`, trên một mảnh ảnh bất kỳ đã kèm mask tương ứng."""
    amt = norm(p.freq_sep)
    ts = norm(p.textured_smoothing)
    ss = norm(p.skin_softening)
    src = np.ascontiguousarray(src)
    m = np.ascontiguousarray(m)
    m3 = _m3(m)

    low, high, bil = _smoothing_basis(src, ipd, p, t, memo)
    if ts > 0:
        w = ts * _tk(t, "fs_textured_max")
        low = low * (1.0 - w) + bil * w

    # ── 3. GHÉP LẠI ──────────────────────────────────────────────────────────────────────
    # `t.fs_high_keep` mặc định 1.0 = giữ nguyên 100% kết cấu. `p.high_frequency` mặc định 10
    # trên thang 0..100, đi qua đường cong mũ `fs_high_gamma` = 2 nên chỉ còn 0.01, nhân với
    # trần `fs_high_max` = 0.35 và với `amt` = 0.45: lớp high mất 0.16% biên độ. ĐÓ LÀ CHỦ Ý —
    # đó là toàn bộ lý do da trong ảnh xuất ra vẫn còn lỗ chân lông.
    hf = norm(p.high_frequency) ** _tk(t, "fs_high_gamma")
    keep = float(t.fs_high_keep) * (1.0 - amt * hf * _tk(t, "fs_high_max"))
    out = low + high * keep

    # Chỉ giữ kết quả TRONG vùng da; ngoài da trả nguyên ảnh gốc.
    out = src * (1.0 - m3) + out * m3

    # ── 5. SKIN SOFTENING ────────────────────────────────────────────────────────────────
    # Một lượt làm mềm bề mặt riêng, đứng SAU phép ghép: nó cố ý ăn cả vào vi tương phản
    # (eps lớn hơn fs_guided_eps một bậc), nên phải là bước cuối của nhánh làm mịn chứ không
    # trộn vào lớp low — trộn vào đó thì lớp high cộng trở lại sẽ triệt tiêu hết tác dụng.
    if ss > 0:
        soft = guided(out, out, _gr(ipd, _tk(t, "fs_soften_radius")), _tk(t, "fs_soften_eps"))
        out = blend(out, soft, m, ss * _tk(t, "fs_soften_max"))

    # ── 6. LOCAL CONTRAST ────────────────────────────────────────────────────────────────
    # KHÔNG làm ở đây. `local_contrast()` là chủ sở hữu duy nhất của p.texture / p.clarity.
    #
    # Trước đây cả hai hàm cùng đọc hai slider đó, và cả hai cùng nằm trong `__all__` — nên
    # pipeline gọi đủ hai bước sẽ áp local contrast HAI LẦN, ra ảnh gắt gấp đôi mức người dùng
    # kéo. Một tham số phải có đúng một nơi tiêu thụ nó.

    # KHÔNG clip ở đây. Bước chỉnh màu chạy TRƯỚC có thể đẩy giá trị vượt 1.0 một cách hợp lệ
    # (exposure dương), và clip giữa chuỗi sẽ cắt cụt vùng sáng vĩnh viễn. Pipeline clip một
    # lần duy nhất ở bước xuất.
    return out


def local_contrast(bgr: np.ndarray, face: Face, p: SkinParams, t: EngineTuning,
                   mc: MaskCache) -> np.ndarray:
    """
    Texture / Clarity — tăng (hoặc giảm) tương phản cục bộ ở HAI bán kính khác nhau.

    Hai thanh trượt này chỉ khác nhau ở BÁN KÍNH, và đó là toàn bộ sự khác biệt:

        texture  bán kính NHỎ  (~0.010 ipd)  → lỗ chân lông, vân da, sợi tóc con
        clarity  bán kính LỚN  (~0.060 ipd)  → khối, độ "dày" của da, cảm giác chiều sâu

    Kéo texture lên trên một khuôn mặt đã làm mịn là cách trả lại cảm giác da thật mà không
    phải hạ freq_sep. Kéo clarity lên là làm mặt "chắc" hơn; kéo xuống là làm mềm cả khối —
    đó là cái vẻ high-key của ảnh beauty.

    CẢ HAI ĐỀU BIPOLAR: âm = làm mềm dải tần đó, dương = tăng cường. Dùng chung đúng một phép
    (cộng thêm một tỉ lệ của dải tần vào chính nó), nên chúng cộng gộp mượt với các bước làm
    mịn ở trên thay vì đánh nhau với chúng.

    Nền của clarity là GUIDED chứ không phải Gaussian. Với bán kính lớn, Gaussian sinh quầng
    sáng dọc theo biên tương phản mạnh — vệt sáng chạy quanh viền tóc và cạnh hàm là dấu hiệu
    nhận ra "ảnh bị kéo clarity" từ cách xa hai mét.

    ---------------------------------------------------------------------------------------
    HÀM NÀY CÒN CHẠY BƯỚC 7: KẾT CẤU BỀ MẶT (`surface`)
    ---------------------------------------------------------------------------------------
    Không phải vì hai việc giống nhau — chúng khác hẳn — mà vì đây là ĐIỂM GỌI CUỐI CÙNG của
    `freqsep` trong `pipeline.apply`, và bề mặt BẮT BUỘC phải đứng sau `skintone.reduce_shine`.
    Nếu Dewy chạy trước, `reduce_shine` sẽ dập ngay những đốm sáng nó vừa tạo, và hai núm quay
    ra đánh nhau (preset "female" bật sẵn reduce_shine = 30, nên đó là ca MẶC ĐỊNH chứ không
    phải ca hiếm).

    Hai bước dùng chung một lần cắt vùng mặt và một lần dựng mask, nên gộp ở đây còn rẻ hơn
    gọi rời. Muốn tách ra thì `surface()` là hàm public, gọi độc lập được — nhưng khi đó phải
    BỎ lời gọi ở đây, không thì hiệu ứng áp hai lần.
    """
    surf = _surface_key(p)
    if bipolar(p.texture) == 0 and bipolar(p.clarity) == 0 and surf is None:
        return np.ascontiguousarray(bgr, dtype=np.float32).copy()

    src = np.ascontiguousarray(bgr, dtype=np.float32)
    m = _face_mask(mc)

    sl = _crop(src.shape[:2], face, t, m)
    if sl is None:
        out = _contrast_core(src, _m3(m), face.ipd, p, t)
        # `_contrast_core` trả về CHÍNH mảng vào khi cả hai thanh trượt bằng 0 — có thể xảy ra
        # từ khi bước bề mặt cũng mở được cổng vào đây. Sao chép trước khi ghi, nếu không sẽ
        # vi phạm quy ước "không module nào sửa ảnh đầu vào tại chỗ" của core.py.
        out = src.copy() if out is src else out
        sl = (slice(None), slice(None))
    else:
        out = src.copy()
        out[sl] = _contrast_core(src[sl], _m3(m[sl]), face.ipd, p, t)

    if surf is not None:
        _surface_inplace(out, m, face.ipd, p, t, surf, sl)
    return out


def _contrast_core(src: np.ndarray, m3: np.ndarray, ipd: float, p: SkinParams,
                   t: EngineTuning) -> np.ndarray:
    """Phần tính của `local_contrast`, trên một mảnh ảnh bất kỳ."""
    tex = bipolar(p.texture)
    cla = bipolar(p.clarity)
    if tex == 0 and cla == 0:
        return src

    out = np.ascontiguousarray(src)
    m3 = np.ascontiguousarray(m3)

    if tex != 0:
        # SÀN KERNEL KHÔNG phải phòng thủ thừa. Bán kính texture là 0.010 ipd; trên một khuôn
        # mặt nhỏ trong khung (IPD 91px, gặp thường xuyên ở proxy) nó ra 0.91 → px() làm tròn
        # thành kernel 1, và Gaussian kernel 1 là PHÉP ĐỒNG NHẤT. Thanh trượt im lặng không làm
        # gì ở proxy rồi lại có tác dụng ở bản xuất — đúng loại lỗi mà quy ước theo-IPD sinh ra
        # để tránh. Đo được trước khi sửa: texture=+100 đổi 1.56/255 ở IPD 331 và 0.00/255 ở IPD 91.
        #
        # ĐỌC TỪ NÚM, KHÔNG PHẢI SỐ 3 GÕ CỨNG (01/08/2026). `fs_texture_min_px` vốn đã tồn tại,
        # đã hiện trên Trung tâm cấu hình, đã lưu vào config/tuning.json — mà KHÔNG dòng nào đọc
        # nó. Người dùng kéo thanh, ảnh không đổi một pixel, và không có gì nói cho họ biết.
        # Mặc định của núm là 3.0, đúng bằng hằng số cũ, nên nối nó KHÔNG đổi hành vi mặc định:
        # đã đo trên ảnh thật, kết quả trùng tới từng bit.
        #
        # KHÔNG tự làm tròn về số lẻ ở đây, dù thang núm chỉ có 3·5·7·9: `px()` đã kết bằng `| 1`
        # và đó là MỘT chỗ duy nhất giữ luật "Gaussian cần kernel lẻ". Lặp lại luật ấy ở đây là
        # hai nơi cùng giữ một quy tắc — thứ sẽ lệch nhau vào ngày một trong hai đổi. Hệ quả cần
        # biết: `from_dict` kẹp giá trị vào [lo, hi] nhưng KHÔNG làm tròn theo bước, nên một
        # preset cũ ghi 4.0 vẫn qua được; lúc đó sàn thật là 5 chứ không phải 4. Kết quả vẫn
        # đúng, chỉ là con số trong file không bằng sàn đang chạy.
        base = blur(out, px(ipd, _tk(t, "fs_texture_radius"),
                            minimum=int(_tk(t, "fs_texture_min_px"))))
        out = out + (out - base) * (tex * _tk(t, "fs_texture_gain")) * m3

    if cla != 0:
        base = guided(out, out, _gr(ipd, _tk(t, "fs_clarity_radius")), _tk(t, "fs_clarity_eps"))
        out = out + (out - base) * (cla * _tk(t, "fs_clarity_gain")) * m3

    return out


def _blur_broad(x: np.ndarray, radius: int) -> np.ndarray:
    """
    Làm mờ bán kính RẤT LỚN, tính ở thang thu nhỏ rồi phóng lại.

    `surf_broad_radius` = 0.30 IPD. Ở proxy 1600px đó là kernel ~55 tap, không sao. Ở kích thước
    xuất, IPD ≈ 1707 px nên nó thành **513 tap** — và đo được: riêng phép mờ đó tốn 1581 ms, làm
    cả bước `surface` mất 5563 ms cho Matte trên một ảnh crop chặt. Export vốn ~4.8 s, tức là
    HƠN GẤP ĐÔI. Một bộ lọc chỉ được bật khi người dùng chọn Matte/Satin/Dewy mà lại đắt hơn cả
    phần còn lại của chuỗi là một hồi quy, không phải một tính năng.
    
    Mờ bán kính lớn theo định nghĩa là một trường TẦN SỐ THẤP: nội dung của nó không thể chứa
    chi tiết nhỏ hơn chính bán kính đó. Nên tính ở thang thu nhỏ là đúng về mặt toán, không phải
    xấp xỉ cho nhanh — thu 1/k rồi mờ bán kính r/k cho cùng một trường, sai khác nằm dưới mức
    lượng tử hoá 8-bit.

    Giữ kernel sau khi thu trong khoảng ~64 tap: đủ mượt để không thấy bậc, đủ nhỏ để rẻ.

    CÒN NỢ SAU LẦN SỬA ĐÓ, ĐÃ TRẢ: hàm này chỉ chữa MỘT phép. Phần còn lại của `surface` vẫn
    chạy hơn hai chục phép từng-pixel ở toàn phân giải và tốn 2.1–2.7 s. Xem `_work_scale` —
    cùng một lập luận, áp cho cả trường sửa thay vì cho một phép mờ.
    """
    if radius <= 65:
        return blur(x, radius)
    k = int(np.ceil(radius / 64.0))
    h, w = x.shape[:2]
    sh, sw = max(1, h // k), max(1, w // k)
    small = cv2.resize(x, (sw, sh), interpolation=cv2.INTER_AREA)
    small = blur(small, max(3, (radius // k) | 1))
    return cv2.resize(small, (w, h), interpolation=cv2.INTER_LINEAR)


def _work_scale(ipd: float, t: EngineTuning) -> float:
    """
    Hệ số thu nhỏ cho LƯỚI LÀM VIỆC của trường sửa bề mặt. 1.0 = không thu.

    Đây là bản tổng quát hoá của bài học đã ghi ở `_blur_broad`, và nó giải quyết phần chi phí
    mà `_blur_broad` KHÔNG chạm tới. Sau khi bán kính rộng đã được đưa về thang nhỏ (1443 → 52
    ms), phần còn lại của `surface` vẫn tốn 2.1–2.7 s ở bản xuất, và profiler cho thấy nó KHÔNG
    nằm ở một phép nào cả: hơn hai chục phép từng-pixel trên mảnh cắt 33 MP, mỗi phép 20–90 ms.
    Không có "thủ phạm" để tối ưu; phải bỏ hẳn việc chạy chúng ở 33 MP.

    Và không cần chạy ở 33 MP. TOÀN BỘ trường sửa `d` đi qua `blur(d, px(ipd, fs_radius))` ở
    cuối — theo định nghĩa nó không chứa thành phần nào nhỏ hơn 0.045 IPD. Một tín hiệu bị chặn
    băng ở 0.045 IPD được lấy mẫu ở bước 1/320 IPD là thừa hơn bảy lần Nyquist. Ba thứ vào
    trường (Y, sat, vmax) đều lấy từ lớp `low`, tức cũng đã bị chặn ở đúng băng đó.

    VÌ SAO NEO THEO IPD CHỨ KHÔNG THEO SỐ PIXEL — và đây là phần đáng giá hơn cả phần tốc độ:
    preview 1600px và bản xuất 5464px giờ tính trường sửa trên CÙNG MỘT LƯỚI (≈ 320 px giữa hai
    đồng tử), thay vì trên hai lưới lệch nhau 5×. Đo trôi lệch preview↔export của riêng trường
    sửa (p99 |Δ| của hiệu, /255, bốn ảnh mẫu, lấy ca xấu nhất):

        lưới nguyên (không thu):  matte 1.31   dewy 2.02
        neo ở 640 IPD:            matte 1.28   dewy 1.69
        neo ở 320 IPD:            matte 1.24   dewy 1.23   ← chọn
        neo ở 200 IPD:            matte 1.23   dewy 1.22

    Tức thu nhỏ làm preview và export KHỚP HƠN, không phải kém đi. 320 vì đó đúng bằng IPD của
    preview 1600px trên một chân dung cắt sát (đo được 332 trên ảnh mẫu 1) — chỗ đó hai đường
    trùng nhau hoàn toàn. Dưới 320 không mua thêm được gì mà bắt đầu ăn vào độ chính xác: quét
    riêng sai khác so với lưới nguyên (p99 trong da) cho 0.54/255 ở 320 nhưng 0.74–3.92 ở 200.

    Ngưỡng 1.25×: dưới mức đó thì phép thu nhỏ tự nó tốn hơn phần tiết kiệm được, nên bỏ qua —
    và nhờ vậy đường preview của ảnh mặt nhỏ chạy ĐÚNG như trước, không thêm một phép resize nào.
    """
    f = _tk(t, "surf_field_ipd")
    return 1.0 if not (ipd > f * 1.25) else f / float(ipd)


def _vmax_vmin(bgr: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """
    Kênh lớn nhất và nhỏ nhất, từng pixel.

    `cv2.max`/`cv2.min` chứ KHÔNG PHẢI `bgr.max(axis=2)`: mảng BGR xen kẽ nên rút gọn theo trục
    cuối là ba phần tử liền nhau rồi nhảy — numpy đi đúng kiểu xấu nhất với cache. Đo trên mảnh
    cắt 0.46 MP: hai lượt `axis=2` mất 10.44 ms, ba lượt `cv2.max/min` mất 0.6 ms.
    """
    b, g, r = cv2.split(bgr)
    return cv2.max(cv2.max(b, g), r), cv2.min(cv2.min(b, g), r)


def _diffuse_base(Y: np.ndarray, msk: np.ndarray, radius: int) -> np.ndarray:
    """
    MỨC DA KHUẾCH TÁN TẠI CHỖ — trung bình độ sáng vùng da trong một cửa sổ rất rộng.

    Đây là bản sửa của lỗi "ánh sáng chia đôi mặt". Bản cũ lấy MỘT phân vị cho cả khuôn mặt, nên
    nửa mặt trong bóng đổ kéo tụt mốc và toàn bộ nửa được chiếu sáng bị đọc là "vượt ngưỡng".
    Đo được trên bốn ảnh mẫu (nửa trái ×0.45, chuyển tiếp mềm; p99 |Δ| CHỈ TÍNH TRONG NỬA SÁNG,
    so với chính ảnh đó khi chiếu sáng đều):

                  trước            sau
        matte   2.2–6.0×        1.13–1.36×
        satin   2.0–3.7×        1.05–1.24×
        dewy    2.6–6.1×        1.11–1.26×

    Trừ nền cục bộ đi rồi mới lấy phân vị thì hai nửa mặt cùng đóng góp vào một phân bố duy nhất,
    và mốc "da bình thường" tự trôi theo bóng đổ. Đề xuất trong báo cáo là lấy phân vị THEO VÙNG
    (tzone / má trái / má phải); tôi bỏ hướng đó vì ba lý do đo được: (1) chuyển tiếp sáng/tối
    thật không trùng ranh giới vùng nào — trong phép thử trên nó cắt ngang giữa vùng chữ T, nên
    chính vùng lớn nhất vẫn dính nguyên lỗi cũ; (2) ba mốc rời rạc phải nội suy lại thành một
    trường trơn, tức là làm đúng việc hàm này làm, chỉ với 3 bậc tự do thay vì liên tục; (3) nó
    buộc `freqsep` phụ thuộc vào tên vùng trong `masks.py`, một module khác đang được sửa.

    CHIA CHO TỔNG TRỌNG SỐ, không chia cho diện tích cửa sổ: gần mép mask (viền hàm, chân tóc)
    cửa sổ chỉ có một phần là da, và chia cho diện tích sẽ kéo nền xuống đúng ở đó — thành một
    vành sáng giả chạy quanh viền mặt.

    Tính ở thang thu nhỏ vì cùng lý do như `_blur_broad`: bán kính 1.20 IPD thành 385 tap ở lưới
    làm việc, và một trường trung bình bán kính 1.20 IPD không thể chứa chi tiết nhỏ hơn thế.
    """
    k = max(1, int(np.ceil(radius / 64.0)))
    h, w = Y.shape[:2]
    if k > 1:
        sh, sw = max(4, h // k), max(4, w // k)
        num = cv2.resize(Y * msk, (sw, sh), interpolation=cv2.INTER_AREA)
        den = cv2.resize(msk, (sw, sh), interpolation=cv2.INTER_AREA)
        rr = max(3, (radius // k) | 1)
    else:
        num, den, rr = Y * msk, msk, radius
    num = blur(num, rr)
    den = blur(den, rr)
    # Sàn 1e-3 chứ không phải 1e-9: ngoài vùng da tử số cũng ~0, và 0/0 ở đó cho NaN lan ra khắp
    # trường qua phép mờ kế tiếp. Sàn này biến chỗ "không có da để lấy trung bình" thành 0, và 0
    # là câu trả lời đúng vì `w` nhân với mask ngay sau đó.
    np.maximum(den, 1e-3, out=den)
    num /= den
    return cv2.resize(num, (w, h), interpolation=cv2.INTER_LINEAR) if k > 1 else num


def surface(bgr: np.ndarray, face: Face, p: SkinParams, t: EngineTuning,
            mc: MaskCache) -> np.ndarray:
    """
    KẾT CẤU BỀ MẶT — None / Matte / Satin / Dewy, cộng thanh Glossiness.

    =============================================================================================
    ĐÂY KHÔNG PHẢI MỘT THANH TRƯỢT BÓNG DẦU CÓ BA NẤC
    =============================================================================================
    `skintone.reduce_shine` đã là thanh trượt bóng dầu, và nó chặn ở `shine_max` = 0.85 vì một
    lý do đã ghi rõ ở đó: da không còn chút phản xạ gương nào thì đọc ra là sáp. Nếu bốn nút này
    cũng chỉ nhân biên độ đốm sáng lên xuống thì chúng là cùng một núm, và không đáng tồn tại.

    Khác biệt nằm ở chỗ `reduce_shine` chỉ có MỘT trục — bao nhiêu — còn bề mặt có BA:

        · LƯỢNG phản xạ gương        bao nhiêu ánh sáng dội thẳng vào ống kính
        · ĐỘ TOÈ / ĐỘ GỌN của lobe   đốm sáng là một chấm gắt hay một mảng loang mềm
        · VI KẾT CẤU giữ lại         lỗ chân lông đọc rõ hơn hay bị màng ẩm lấp bớt

    Trục thứ hai mới là trục quyết định, và nó là trục mà `reduce_shine` KHÔNG có. Bằng chứng:
    Satin ở đây có `broad` DƯƠNG trong khi `tight` ÂM — nó HẠ lõi hẹp xuống rồi TRẢ ánh sáng đó
    lại thành một mảng rộng. Tổng lượng sáng gần như không đổi; chỉ hình dạng đổi. Không giá trị
    nào của `reduce_shine` làm được việc đó.

    Cách hai bước GHÉP VỚI NHAU: `reduce_shine` là bước SỬA (bỏ đi vệt dầu không ai muốn), chạy
    trước trong pipeline; bước này là bước HOÀN THIỆN (quyết định bề mặt còn lại phản xạ ra sao),
    chạy sau. Thứ tự đó là bắt buộc — nếu Dewy chạy trước, `reduce_shine` sẽ dập ngay chính
    những đốm sáng vừa được tạo ra, và hai núm sẽ đánh nhau thay vì chồng lên nhau. Trần 0.85
    của `reduce_shine` vẫn nguyên giá trị: nó bảo đảm luôn còn ≥ 15% phản xạ gương để bước này
    có cái mà tạo hình.

    =============================================================================================
    KHÔNG MỘT NGƯỠNG NÀO LÀ HẰNG SỐ TUYỆT ĐỐI
    =============================================================================================
    Mức "da khuếch tán" là một TRƯỜNG, không phải một số: trung bình độ sáng vùng da trong cửa
    sổ `surf_base_radius` quanh mỗi điểm (xem `_diffuse_base`). Biên độ phản xạ gương `span` là
    hiệu giữa phân vị `surf_top_pct` và `surf_base_pct` của độ sáng ĐÃ TRỪ trường đó — ĐO ĐƯỢC,
    không phải một số L* định sẵn. Trên da sẫm dưới cùng ánh sáng, cả hai phân vị cùng tụt nên
    hiệu vẫn đúng; trên một ảnh thiếu sáng chúng cùng tụt lần nữa. Ngưỡng bão hoà cũng nhân với
    trung vị bão hoà của chính vùng da đó. Khoảng trống tới trắng trừ đi biên độ kết cấu đo
    được (`surf_head_pct`). Mọi bán kính đo theo IPD, và từ nay cả LƯỚI TÍNH cũng neo theo IPD
    (`_work_scale`), nên preview 1600px và bản xuất 5464px cho cùng một hình.

    Chỗ CÒN LÀ LỰA CHỌN chứ không phải phép đo: bảng `_SURFACES`. Đó là định nghĩa của bốn cái
    tên, không phải hiệu chỉnh theo ảnh nào — "matte" phải nén nhiều hơn "satin" trên MỌI khuôn
    mặt, nếu không thì cái tên vô nghĩa. Điều thay đổi theo ảnh là BIÊN ĐỘ mà các hệ số đó nhân
    vào (`span`), và biên độ ấy đo từ ảnh.

    =============================================================================================
    CÁI GÌ THẬT SỰ ĐIỀU KHIỂN DEWY — ĐỌC TRƯỚC KHI CHỈNH BẢNG `_SURFACES`
    =============================================================================================
    Bảng điều khiển LƯỢNG SỬA MONG MUỐN. Trần mềm điều khiển LƯỢNG SỬA ẢNH NÀY CHỊU ĐƯỢC. Với
    Matte và Satin hai thứ đó gần như trùng nhau; với Dewy trên một tấm phơi sáng tới sát trần
    thì KHÔNG, và trần mới là thứ quyết định. Nói bảng định nghĩa cả bốn cái tên, như bản trước
    của docstring này nói, là sai — đo tỉ lệ biên độ trần mềm GIỮ LẠI ở đúng những pixel hiệu
    ứng nhắm vào (top 0.5% của |d| trong da), bốn ảnh mẫu:

                        trước đợt sửa      sau
        matte              99.2–99.5%     99.7–99.8%
        satin              44.2–79.2%     96.9–99.8%
        dewy                6.0–13.8%     15.2–45.0%   ← trần vẫn là thứ quyết định

    Với Matte và Satin bảng giờ điều khiển thật (≥ 96.9%). Với Dewy thì không, và KHÔNG THỂ:
    trên bốn ảnh này lớp low ở lõi đốm sáng đã ở vmax = 0.977–0.996, tức chỉ còn 1–6/255 chỗ
    trống tới trắng. Không hệ số nào trong bảng thắng được điều đó; đẩy tiếp chỉ là xoá thông
    tin. `giữ = 15–45%` chính là con số đó, không phải một tuỳ chọn thẩm mỹ.

    Khác biệt so với bản cũ là NGUỒN của trần. Trước: `surf_headroom` = 0.88 — "được tiêu 88%
    khoảng trống", một con số không đo từ đâu cả, và nó còn KHÔNG giữ nổi lời hứa của chính nó
    ("không bao giờ đẩy một đốm sáng lên trắng bệt"): đếm pixel da chạm trần ≥ 0.999 trước và
    sau Dewy cho 2.78 → 4.87%, 0.83 → 1.97%, 5.42 → 8.58%, 3.31 → 5.35% — Dewy gần như NHÂN ĐÔI
    số pixel cháy. Lý do: khoảng trống đo trên lớp `low`, còn pixel thật là `low + high`, và
    biên độ dải cao đo được là 6.1–7.5/255 — lớn gấp mấy lần chỗ trống còn lại.

    Nay trần là `(1 − vmax) − tex`, với `tex` là phân vị `surf_head_pct` của biên độ kết cấu ĐO
    TRÊN CHÍNH ẢNH NÀY. Cùng phép đếm: 2.78 → 2.71%, 0.83 → 0.83%, 5.42 → 5.47%, 3.31 → 3.22%.
    Hai ảnh còn giảm. Lời hứa giờ đúng.

    Và trần THẬT SỰ đến từ ảnh, không phải từ một hằng số trá hình — bằng chứng: nhân cả ảnh với
    một hệ số phơi sáng để mở khoảng trống ra, rồi đo lại tỉ lệ Dewy giữ được:

        ×1.00  45.0% / 22.4%      ×0.85  87.6% / 90.0%
        ×0.70  96.9% / 98.0%      ×0.55  99.0% / 99.4%      (ảnh mẫu 1 / ảnh mẫu 2)

    Trên ảnh còn khoảng trống, bảng giành lại quyền điều khiển gần như hoàn toàn. Trong suốt
    phép thử đó `|d| / span` đứng nguyên ở 1.40 và 1.17 — tức phần BẢNG quyết định không đổi
    một chữ số, chỉ phần ẢNH quyết định đổi. Một hằng số hiệu chỉnh không làm được như vậy.

    RỦI RO ĐÃ BIẾT — ÁNH SÁNG CHIA ĐÔI MẶT, VÀ MATTE MỚI LÀ BỀ MẶT ĐÁNG LO. Bản trước của ghi
    chú này chỉ vào Dewy và nói cổng bão hoà che chở được Matte. Đo ra thì ngược: dựng ca nửa
    trái ×0.45 với chuyển tiếp mềm, p99 |Δ| CHỈ TÍNH TRONG NỬA SÁNG, trước đợt sửa
    Matte cho 34.4–49.0/255 (≈ 12–17 L*) — sai số TUYỆT ĐỐI lớn nhất trong ba bề mặt, gấp 2.2–
    6.0 lần chính nó dưới ánh sáng đều. Cổng bão hoà không che được vì nó lọc theo MÀU, còn lỗi
    này là lỗi MỐC ĐỘ SÁNG; `sat_relax` = 0.00 của Matte chỉ làm Matte nhạy hơn với mốc đó, chứ
    không miễn nhiễm. Sau khi thay mốc toàn cục bằng trường cục bộ: 14.4–19.9/255 (≈ 5–7 L*),
    tức 1.13–1.36 lần mức của chính nó dưới ánh sáng đều. Còn dư địa, và nếu ai đó cần siết
    tiếp thì núm phải xem là `surf_base_radius` (đã quét, xem ở đó), không phải bảng `_SURFACES`.

    Trả về MẢNG MỚI float32 BGR. Không sửa `bgr` tại chỗ.
    """
    out = np.ascontiguousarray(bgr, dtype=np.float32).copy()
    key = _surface_key(p)
    if key is None:
        return out                      # 'none' — TỪNG BIT giống ảnh vào. Đây là cả lời hứa.

    m = _face_mask(mc)
    sl = _crop(out.shape[:2], face, t, m) or (slice(None), slice(None))
    _surface_inplace(out, m, face.ipd, p, t, key, sl)
    return out


def _surface_inplace(out: np.ndarray, m: np.ndarray, ipd: float, p: SkinParams,
                     t: EngineTuning, key: str, sl) -> None:
    """
    Ruột của `surface`, CỘNG THẲNG vào `out` — không cấp phát thêm một bản sao toàn khung.

    Viết tại chỗ vì `local_contrast` đã tạo bản sao rồi; thêm một bản sao nữa ở 5464px là 350 MB
    và ~180 ms đi thẳng vào thời gian kéo thanh trượt. Người gọi chịu trách nhiệm bảo đảm `out`
    đã là mảng của riêng mình.

    HÌNH DẠNG CỦA HÀM NÀY LÀ MỘT QUYẾT ĐỊNH VỀ CHI PHÍ, không phải thứ tự tự nhiên của thuật
    toán. Toàn bộ phần TÍNH chạy trên LƯỚI LÀM VIỆC neo theo IPD (`_work_scale`), và chỉ đúng
    bốn phép chạm vào 33 MP của bản xuất:

        1  thu nhỏ ảnh xuống lưới làm việc          (INTER_AREA, 3 kênh)
        2  phóng trường sửa `d` (và cổng hf) lên    (INTER_LINEAR, 1 kênh — rẻ)
        3  nhân `d` với mask ở toàn phân giải       (chốt chặn, xem cuối hàm)
        4  cộng `d` vào ảnh                         (merge + cv2.add)

    Bản trước có hơn hai chục phép ở 33 MP. Đo bằng profiler trên ảnh mẫu 1 (mảnh cắt 33.2 MP):
    không có thủ phạm nào cả — `split` 300 ms, số hạng hf 260 ms, `sat` 176 ms, phép cộng cuối
    135 ms, `np.where` của trần 84 ms, hai `_smoothstep` 160 ms… mỗi thứ vài phần trăm.

    Hai chi tiết nhỏ hoá ra to, và cả hai đều đo được chứ không phải "chắc là nhanh hơn":

    · `cv2.merge([d,d,d])` + `cv2.add` THAY VÌ `sub += d[..., None]`. Broadcast (H,W,1) lên
      (H,W,3) trong numpy là 118–214 ms ở 33 MP; merge rồi cộng bằng OpenCV là 23 ms. Cùng kết
      quả từng bit. Numpy đi theo trục cuối với sải 3, tức mỗi cache line dùng được một phần ba.

    · SỐ HẠNG `hf` LÀM TRÊN ĐỘ SÁNG, không trên ba kênh. Vừa rẻ hơn (một mảng 1 kênh thay vì ba,
      và ghép được vào cùng `d` trước khi merge: 220 ms → 77 ms), vừa ĐÚNG HƠN theo đúng lập
      luận đã dùng cho `d` ở bước 5: vi địa hình da là HÌNH HỌC, nên nó điều biến độ sáng chứ
      không điều biến sắc. Cộng thêm dải cao của từng kênh riêng là bơm cả nhiễu màu lên theo.
    """
    sub = out[sl]                       # VIEW — mọi phép ghi dưới đây ghi thẳng vào `out`
    msk = np.ascontiguousarray(m[sl], dtype=np.float32)
    # ── SUY GIẢM, KHÔNG NÉM ────────────────────────────────────────────────────────────────
    # Ảnh xám, ảnh 1 kênh, ảnh 1×1, mask rỗng (không thấy da) — tất cả về không-làm-gì. Không
    # có nhánh nào ở dưới chịu được ảnh không phải 3 kênh, và ném lỗi ở đây là làm chết cả
    # pipeline vì một ảnh sản phẩm lẫn trong buổi chụp.
    #
    # `ipd` cũng phải kiểm: `core.px` gọi `int(round(ipd * k))`, và `int(nan)` NÉM ValueError.
    # Đo được: bộ thử suy giảm 144 ca, ca duy nhất còn ném ở cả bản cũ lẫn bản mới là IPD = NaN.
    # Chặn ở đây thay vì ở `core.px` vì core.py thuộc người khác.
    if sub.ndim != 3 or sub.shape[2] != 3 or sub.size == 0 or float(msk.max()) <= 1e-4:
        return
    if not (np.isfinite(ipd) and ipd > 0.0):
        return

    cfg = _SURFACES[key]
    s = _gloss_scale(p, cfg, t)
    src = np.ascontiguousarray(sub, dtype=np.float32)
    H, W = src.shape[:2]

    # ── 1. LƯỚI LÀM VIỆC ──────────────────────────────────────────────────────────────────
    # `src` có thể LÀ `sub` (khi mảnh cắt đã liền khối, tức khi hộp cắt trùng cả khung). Điều
    # đó an toàn vì mọi phép đọc `src` ở dưới đều xảy ra TRƯỚC phép ghi duy nhất vào `sub`, ở
    # dòng cuối hàm. Đừng chèn thêm phép ghi nào vào giữa.
    sc = _work_scale(ipd, t)
    if sc < 1.0 and H * sc >= 16 and W * sc >= 16:
        sh, sw = max(8, int(round(H * sc))), max(8, int(round(W * sc)))
        small = cv2.resize(src, (sw, sh), interpolation=cv2.INTER_AREA)
        msk_s = cv2.resize(msk, (sw, sh), interpolation=cv2.INTER_AREA)
        ipd_s = ipd * sh / H            # IPD THẬT của lưới, không phải IPD mong muốn
    else:
        sc, small, msk_s, ipd_s = 1.0, src, msk, ipd

    # ── 2. DÙNG LẠI ĐÚNG PHÉP TÁCH CỦA MODULE ─────────────────────────────────────────────
    # `low` là nơi phản xạ gương sống (đốm sáng cỡ 0.05–0.20 IPD). KHÔNG gọi `split()`: lớp
    # `high` của nó là một mảng 3 kênh toàn phân giải mà bước này không còn dùng tới (số hạng
    # `hf` lấy dải cao của ĐỘ SÁNG, ở cuối hàm), và riêng phép trừ đó là 100 ms ở 33 MP.
    low = blur(small, px(ipd_s, t.fs_radius))
    Y = cv2.cvtColor(low, cv2.COLOR_BGR2GRAY)
    vmax, vmin = _vmax_vmin(low)
    # Bão hoà HSV, tính thẳng thay vì `cvtColor(BGR2HSV)`: định nghĩa của S trong HSV đúng bằng
    # (max − min) / max, nên hai cách cho CÙNG một số, còn cách này bỏ được một lượt chuyển
    # không gian màu. Tính trên `low` chứ không trên `small` để một sợi tóc con hay một lỗ chân
    # lông tối không tự tạo ra một điểm bão hoà cao giả.
    sat = (vmax - vmin) / np.maximum(vmax, 1e-4)

    # ── 3. NGƯỠNG ĐO TỪ CHÍNH KHUÔN MẶT NÀY ───────────────────────────────────────────────
    # `rel` = độ sáng ĐÃ TRỪ mức da khuếch tán TẠI CHỖ. Mọi ngưỡng ở dưới nói về `rel`, nên
    # chúng là ngưỡng về ĐỘ NỔI của đốm sáng so với vùng da quanh nó, không phải về độ sáng
    # tuyệt đối — đó là toàn bộ cách ánh sáng chia đôi mặt bị vô hiệu. Xem `_diffuse_base`.
    # SÀN 3 Ở ĐÂY GIỮ NGUYÊN SỐ CỨNG — quyết định có cân nhắc, ngày 01/08/2026, cùng đợt nối
    # `fs_texture_min_px`. Ba chỗ `minimum=3` trong khối Surface (đây, `r_field`, `_blur_broad`)
    # thuộc họ núm `surf_*`, KHÔNG thuộc Texture. Đem `fs_texture_min_px` — nhãn "Sàn bán kính
    # Texture", nhóm "Local contrast" — sang điều khiển bán kính của Surface là để một núm nói
    # dối về việc nó làm; sửa Texture sẽ đổi ngầm độ bóng da, và không ai lần ra được vì sao.
    # Muốn chỉnh được sàn của Surface thì thêm `surf_min_px` riêng, đừng dùng chung.
    rel = Y - _diffuse_base(Y, msk_s, px(ipd_s, _tk(t, "surf_base_radius"), minimum=3))

    # Lấy mẫu THƯA để số điểm mẫu gần như không đổi theo độ phân giải (`_SAMPLE_TARGET`). Hai
    # cái lợi, và cái thứ hai mới là cái chính:
    #   · rẻ hơn: sắp xếp vài triệu phần tử để lấy một phân vị là lãng phí;
    #   · preview và export lấy phân vị trên hai cỡ mẫu XẤP XỈ BẰNG NHAU, nên hai đường cho
    #     cùng một ngưỡng thay vì hai ước lượng có phương sai khác nhau.
    step = max(1, int(round((msk_s.size / _SAMPLE_TARGET) ** 0.5)))
    rels, sats, msks = rel[::step, ::step], sat[::step, ::step], msk_s[::step, ::step]
    vmaxs = vmax[::step, ::step]
    sel = _selector(msks)
    if not sel.any():
        return
    # `float(...)` KHÔNG phải làm đẹp. `np.percentile` trả về np.float64, và một vô hướng
    # np.float64 NÂNG KIỂU cả mảng float32 lên float64 (quy tắc NEP 50 của NumPy 2: vô hướng
    # numpy "mạnh", vô hướng Python "yếu"). Để nguyên thì `rel - base` ra float64 và toàn bộ
    # chuỗi ở dưới chạy ở độ chính xác kép — gấp đôi bộ nhớ, gấp đôi băng thông, không thêm
    # một chữ số có nghĩa nào cho dữ liệu vốn là 8 bit.
    _pcts = np.percentile(rels[sel], [_tk(t, "surf_base_pct"), _tk(t, "surf_top_pct")])
    base, top = float(_pcts[0]), float(_pcts[1])
    span = top - base
    s_med = float(np.median(sats[sel]))
    # `span` nhỏ nghĩa là khuôn mặt này KHÔNG CÓ phản xạ gương nào để tạo hình (đã phủ phấn kỹ,
    # hoặc ánh sáng toàn khuếch tán). Không làm gì là câu trả lời đúng — bịa ra một đốm sáng ở
    # chỗ vật lý không có là vẽ, không phải retouch. 1e-4 ở thang 0..1 là 0.026/255, tức dưới
    # cả bước lượng tử hoá của ảnh 8 bit: đây là sàn số học, không phải một ngưỡng thẩm mỹ.
    if not (np.isfinite(base) and np.isfinite(s_med)) or span <= 1e-4:
        return

    # BIÊN ĐỘ KẾT CẤU, đo trên chính ảnh này: pixel thật cao hơn lớp `low` bao nhiêu. Đây là
    # thứ thay cho hằng số `surf_headroom` = 0.88 — xem docstring của `surface`.
    #
    # Đo trên LƯỚI LÀM VIỆC chứ không ở toàn phân giải, và đó là một sự đánh đổi có chủ ý: biên
    # độ kết cấu trên mỗi pixel PHỤ THUỘC ĐỘ PHÂN GIẢI (đo được 11.5–14.0/255 ở 45 MP nhưng chỉ
    # 7.4–10.2/255 trên cùng khuôn mặt ở proxy 1600px — cảm biến nhiễu nhiều hơn ở từng pixel).
    # Lấy số ở toàn phân giải thì trần của preview và của bản xuất khác nhau 1.3–1.8 lần, và
    # trôi lệch preview↔export của Dewy đo được tăng từ 1.23 lên 2.10/255. Lưới làm việc neo
    # theo IPD nên số này neo theo IPD luôn. Cái giá: ở bản xuất ta dự phòng hụt ~3/255 so với
    # biên độ thật — đã kiểm bằng phép đếm pixel chạm trần, mức tăng còn +0.05 điểm %.
    tex = max(0.0, float(np.percentile(
        (small[::step, ::step].max(axis=2) - vmaxs)[sel], _tk(t, "surf_head_pct"))))

    # ── 4. TRƯỜNG PHẢN XẠ GƯƠNG: NỔI **VÀ** NHẠT MÀU ──────────────────────────────────────
    # Hai điều kiện NHÂN với nhau. Điều kiện thứ hai mới là điều kiện phân biệt thật, và nó là
    # vật lý: phản xạ gương dội lại ánh sáng NGUỒN, chưa đi qua lớp melanin, nên nó nhạt màu.
    # Một vùng má chỉ đơn thuần hứng sáng mạnh thì vẫn giữ nguyên sắc da. Bỏ điều kiện này là
    # mọi vùng sáng trên mặt đều bị xử lý, và khuôn mặt mất hết khối.
    #
    # `sat_relax` nới lỏng điều kiện đó theo từng bề mặt, và có lý do riêng cho từng con số:
    # Matte = 0.00 vì nó NÉN, mà nén nhầm một gò má được đánh sáng là làm bẹt mặt — sai lầm
    # đắt nhất. Dewy = 0.45 vì nó THÊM, và thứ nó cần là các ĐIỂM CAO hình học (sống mũi, gò
    # má, cung mày) — trên một khuôn mặt khô hoàn toàn thì chưa có đốm gương nào để nhân lên,
    # nhưng điểm cao thì luôn có. Da ướt thật cũng phản xạ ở đúng những chỗ đó.
    relax = cfg["sat_relax"]
    w = _smoothstep(rel, base, base + span)
    if relax < 1.0:
        w_sat = _smoothstep(sat, s_med * _tk(t, "shine_sat_hi"), s_med * _tk(t, "shine_sat_lo"))
        if relax > 0.0:
            w_sat *= 1.0 - relax
            w_sat += relax
        w *= w_sat
    w *= msk_s

    # ── 5. TÁCH LOBE RỘNG / LÕI HẸP ───────────────────────────────────────────────────────
    # `minimum=3` số cứng — họ núm `surf_*`, không phải Texture. Xem quyết định 01/08 ghi ở
    # chỗ `surf_base_radius` phía trên.
    r_field = px(ipd_s, t.fs_radius * _tk(t, "surf_field_smooth"), minimum=3)
    e = rel - base
    # KẸP Ở ĐÚNG `span`. Phần vượt quá `span` nghĩa là pixel này đã nằm TRÊN đỉnh phân bố phản
    # xạ gương của chính ảnh nó — nó đã cháy, hoặc nó là một nguồn sáng lọt vào khung, chứ
    # không phải "một đốm sáng đậm hơn nữa". Không kẹp thì `e` chạy tuyến tính không giới hạn
    # và hai hệ số trong `_SURFACES` mất hết đơn vị: biên độ thật do đuôi phân bố quyết định.
    # Đo trên bốn ảnh mẫu, biên độ Matte (p99 |Δ| trong da, /255) theo mức kẹp:
    #     0.50×span → 6.5     0.75× → 9.9     1.00× → 12.9     1.50× → 14.4     không kẹp → 14.4
    # tức từ 1.5×span trở lên là bão hoà. Chọn 1.00 vì đó là con số DUY NHẤT có định nghĩa
    # ("đúng bằng biên độ phản xạ gương đo được"); giá phải trả là 10% biên độ.
    np.clip(e, 0.0, span, out=e)
    e *= w
    # Làm mượt TRƯỜNG SỬA trước khi cộng/trừ. Cùng bài học đã ghi ở `skintone.reduce_shine`:
    # trường sửa còn tần số cao thì phép cộng/trừ sẽ bào mất lỗ chân lông ở đúng vùng vừa xử
    # lý — tức là hỏng đúng thứ mà cả module này tồn tại để giữ.
    e = blur(e, r_field)
    # `minimum=3` số cứng — cùng lý do, xem quyết định 01/08 ở `surf_base_radius`.
    e_broad = _blur_broad(e, px(ipd_s, _tk(t, "surf_broad_radius"), minimum=3))
    # PHẦN DƯƠNG của lõi. Quanh mỗi đốm sáng, `e − e_broad` có một vành ÂM; cộng nguyên cả vành
    # đó vào là vẽ một quầng tối bao quanh mỗi điểm sáng — dấu hiệu "ảnh bị chỉnh" nhận ra được
    # từ xa. Chỉ lấy phần dương thì Dewy nống đúng cái lõi, Matte gỡ đúng cái lõi.
    e -= e_broad                        # `e` không còn cần nữa → dùng lại chính bộ nhớ của nó
    np.maximum(e, 0.0, out=e)
    e_tight = e

    # ── 6. LƯỢNG SỬA — VÔ SẮC, VÌ PHẢN XẠ GƯƠNG VỐN VÔ SẮC ────────────────────────────────
    # Cộng/trừ ĐỀU NHAU trên ba kênh chứ không nhân hay đổi sắc. Đó là vật lý chứ không phải
    # tiện tay: đốm sáng gương mang MÀU CỦA NGUỒN SÁNG (studio strobe ≈ trung tính) chứ không
    # mang màu da, nên thêm nó là cộng một lớp gần trung tính, và gỡ nó là trừ đúng lớp ấy.
    # Hệ quả tự nhiên: Matte làm màu da đậm lại một chút (bỏ lớp trắng phủ lên), Dewy làm đốm
    # sáng nhạt màu đi. Cả hai đều đúng chiều.
    #
    # Trả sắc cho vùng dầu vẫn là việc của `skintone.reduce_shine` (`shine_chroma_restore`) và
    # nó chạy TRƯỚC bước này — chia vai như vậy để không có hai chỗ cùng kéo a*/b*.
    d = e_broad                         # dùng lại bộ nhớ của e_broad
    d *= cfg["broad"] * s
    e_tight *= cfg["tight"] * s
    d += e_tight

    # ── 6b. LÀM ĐỀU KHUẾCH TÁN — trục `smooth`, xem bảng `_SURFACES` ──────────────────────
    # Kéo độ sáng lớp low về nền guided bán kính 0.060 IPD, trên TOÀN vùng da. Đây là đúng
    # phép negative-clarity của `_contrast_core` (cùng bán kính, cùng eps, cùng lý do dùng
    # guided), chỉ khác hai chỗ:
    #   · chạy trên Y của lớp LOW ở lưới làm việc — rẻ (một kênh, ~0.3 MP) và tự nó đã bị
    #     chặn băng dưới 0.045 IPD, nên hiệu chỉ sống ở dải 0.045–0.12 IPD: đúng dải "gợn
    #     sắc độ" cần làm đều, không đụng được lỗ chân lông dù muốn;
    #   · gộp vào `d` TRƯỚC trần mềm, nên khoảng-trống-tới-trắng vẫn được một chỗ duy nhất
    #     bảo hộ, và phần dương của nó (lấp hõm tối) cũng bị trần chặn như mọi thành phần khác.
    # Nhân `s` (Glossiness) vì `s` là LIỀU của cả preset: matte kéo gloss xuống là phấn dày
    # hơn — lì hơn VÀ mịn hơn cùng nhau, một thanh trượt một nghĩa.
    sm = cfg["smooth"] * s
    if sm > 1e-6:
        even = guided(Y, Y, _gr(ipd_s, _tk(t, "surf_smooth_radius")),
                      _tk(t, "surf_smooth_eps"))
        even -= Y
        even *= sm * msk_s
        d += even

    # TRẦN MỀM THEO KHOẢNG TRỐNG CÒN LẠI, TRỪ BIÊN ĐỘ KẾT CẤU. Dewy cộng vào đúng những pixel
    # vốn đã sáng nhất; không có trần thì nó đẩy đầu mũi lên trắng bệt và thông tin ở đó mất
    # hẳn, không bước nào sau cứu được. Phải MỀM chứ không phải `minimum()`: kẹp cứng để lại
    # một đường gãy trong trường sửa, và đường gãy đó hiện thành viền nhìn thấy được ngay giữa
    # đốm sáng.
    #
    # Dạng đại số  d/√(1+(d/h)²)  chứ không phải dạng mũ  h·(1−e^(−|d|/h)).  Cả hai đều bằng d
    # khi |d| ≪ h, bão hoà đúng về h khi |d| ≫ h, đạo hàm liên tục ở mọi điểm, và LẺ theo d nên
    # không thiên vị chiều sáng hay chiều tối. Chọn dạng đại số vì hai lý do:
    #
    #   · nó không cần `exp` và `sign` — đo trên mảnh cắt 0.46 MP: 2.67 ms → 1.0 ms;
    #   · nó BÁM SÁT ĐƯỜNG THẲNG lâu hơn trong vùng làm việc, và đó mới là điều quan trọng.
    #     Ở |d| = h/2, dạng đại số giữ 89% biên độ còn dạng hữu tỉ d/(1+|d|/h) chỉ giữ 67%.
    #
    # ĐỌC KỸ: câu trên chỉ đúng ở |d| ≈ h/2, và Matte/Satin làm việc ở đó (giữ 96.9–99.8%).
    # DEWY THÌ KHÔNG — nó chạy ở |d| ≈ 1–6 h trên ảnh phơi sáng sát trần, và ở đó trần mềm
    # KHÔNG phải "chỉ ra tay ở chỗ sắp cháy", nó chính là thứ định ra biên độ. Đó là hành vi
    # đúng (không thể làm sáng thêm một pixel đã ở 0.99) nhưng phải nói ra, không được giấu sau
    # bảng `_SURFACES`. Toàn bộ số đo ở docstring của `surface`.
    #
    # Khoảng trống đo trên lớp LOW, không trên `src` — dùng lại đúng `vmax` đã tính ở trên. Nếu
    # đo trên `src` thì mỗi lỗ chân lông tối lại mở thêm khoảng trống cho riêng nó, và trần biến
    # thành một hàm dao động ở tần số cao — tức là chính cái trần lại bơm kết cấu giả vào. Trên
    # lớp low nó là một trường trơn; `tex` bù lại đúng phần dao động đã bỏ đi, bằng MỘT số.
    head = np.where(d >= 0.0, 1.0 - vmax, vmax)
    head -= tex
    # Sàn 1e-4: `vmax` có thể > 1 (bước chỉnh màu trước đó được phép đẩy vượt 1.0 một cách hợp
    # lệ) hoặc < 0, và `tex` còn trừ thêm nữa, nên khoảng trống ra âm là chuyện bình thường chứ
    # không phải ca hiếm. Chặn sàn biến ca đó thành "không còn chỗ", đúng nghĩa vật lý, thay vì
    # thành một phép chia cho số âm.
    np.maximum(head, 1e-4, out=head)
    scale = d / head
    scale *= scale
    scale += 1.0
    np.sqrt(scale, out=scale)
    d /= scale

    # GIỚI HẠN TRƯỜNG SỬA VỀ ĐÚNG DẢI LOW — đúng bài học đã ghi ở bước 2 của `_smooth_core`.
    # Cho `d` đi qua CHÍNH bộ lọc đã dùng để tách low/high thì theo định nghĩa nó không còn
    # thành phần nào nằm trong dải high, nên bước bề mặt KHÔNG THỂ ăn vào kết cấu — mọi thay
    # đổi kết cấu chỉ còn đến từ hệ số `hf` bên dưới, một chỗ duy nhất, kiểm toán được.
    #
    # Đây không phải phòng xa. Đo trước khi có dòng này: Satin với hf = 1.00 CHẰN CHẶN vẫn làm
    # tụt 0.76% năng lượng dải cao (99.24% trên ảnh mẫu 3). Nguồn rò là hai phi tuyến —
    # smoothstep và trần mềm — cộng với biên mask, chúng sinh hài bậc cao từ một tín hiệu vốn
    # trơn. Blur cuối cùng dập đúng phần đó. Làm mờ SAU khi kẹp trần chứ không trước: Gaussian
    # là trung bình có trọng số nên nó không thể nâng giá trị lớn nhất lên, trần vẫn đúng.
    #
    # Không mất gì về hiệu quả: `e_tight` biến thiên ở thang 0.30 IPD, còn bộ lọc này cắt ở
    # 0.045 IPD — nhỏ hơn gần bảy lần, nên hình dạng đốm sáng không suy suyển.
    d = blur(d, px(ipd_s, t.fs_radius))

    # ── 7. VI KẾT CẤU, CHỈ TRONG VÙNG CÓ PHẢN XẠ GƯƠNG ────────────────────────────────────
    # Cộng thêm một tỉ lệ dải cao của ĐỘ SÁNG vào chính nó — đúng phép mà `local_contrast`
    # dùng, chỉ khác là cổng theo trường phản xạ gương thay vì theo cả vùng da. Nhờ vậy Matte
    # làm lỗ chân lông ở vùng chữ T rõ lên (chỗ vừa gỡ lớp bóng đi) mà không đụng tới má, còn
    # Dewy chỉ làm mềm vi tương phản ở đúng chỗ "ướt". Toàn mặt thì cả hai đều sai.
    hf = 1.0 + (cfg["hf"] - 1.0) * s
    use_hf = abs(hf - 1.0) > 1e-6
    if use_hf:
        gate = blur(w, r_field)
        np.clip(gate, 0.0, 1.0, out=gate)
        gate *= hf - 1.0
        Ylow = Y

    # ── 8. LÊN TOÀN PHÂN GIẢI — bốn phép, đếm được ────────────────────────────────────────
    if sc < 1.0:
        d = cv2.resize(d, (W, H), interpolation=cv2.INTER_LINEAR)
        if use_hf:
            gate = cv2.resize(gate, (W, H), interpolation=cv2.INTER_LINEAR)
            Ylow = cv2.resize(Y, (W, H), interpolation=cv2.INTER_LINEAR)
    # CHỐT CHẶN CUỐI, VÀ NÓ PHẢI Ở TOÀN PHÂN GIẢI. `w` đã nhân `msk_s` rồi, nhưng ba phép mờ
    # sau đó cộng với phép phóng lưới làm trường loang ra tới ~0.045 IPD ngoài chỗ mask bằng 0.
    # Nhân lại ở đây là thứ duy nhất bảo đảm KHÔNG một pixel nào ngoài da bị đụng — mống mắt,
    # môi, chân mày, phông nền. Nhân ở lưới nhỏ rồi phóng lên thì phép nội suy tự nó rò ngược
    # ra vài pixel. Giá: 5 ms trên một kênh ở 33 MP.
    d *= msk
    if use_hf:
        gate *= msk
        hi = cv2.subtract(cv2.cvtColor(src, cv2.COLOR_BGR2GRAY), Ylow)
        cv2.multiply(hi, gate, dst=hi)
        cv2.add(d, hi, dst=d)           # gộp vào `d` để chỉ còn MỘT lượt merge + MỘT lượt cộng

    # KHÔNG clip ở đây. Pipeline clip đúng một lần ở bước xuất; clip giữa chuỗi cắt cụt vùng
    # sáng vĩnh viễn. Trần mềm ở trên đã bảo đảm không vượt quá khoảng trống đo được.
    cv2.add(sub, cv2.merge([d, d, d]), dst=sub)


def split(bgr: np.ndarray, ipd: float, t: EngineTuning) -> tuple[np.ndarray, np.ndarray]:
    """
    Tách một ảnh thành (low, high) đúng theo quy ước của module này.

    Tách riêng ra vì `blemish.py` và `wrinkle.py` cũng cần đúng phép tách đó — chúng sửa lớp
    low rồi cộng lại lớp high không đổi. Dùng chung một hàm để cả ba module không trôi lệch
    bán kính của nhau; lệch bán kính giữa hai module là cách chắc chắn để một module xoá mất
    kết cấu mà module kia vừa giữ.
    """
    src = np.ascontiguousarray(bgr, dtype=np.float32)
    low = blur(src, px(ipd, t.fs_radius))
    return low, src - low


def high_energy(bgr: np.ndarray, ipd: float, t: EngineTuning,
                mask: np.ndarray | None = None) -> float:
    """
    Năng lượng lớp high-frequency (phương sai có trọng số) trong một vùng.

    ĐÂY LÀ THƯỚC ĐO NGHIỆM THU CỦA CẢ MODULE, không phải tiện ích gỡ lỗi. So giá trị trước và
    sau `smooth_skin`: tỉ lệ phải > 95% ở preset mặc định. Nếu một thay đổi nào đó trong engine
    làm tụt con số này, thay đổi đó đang làm mờ da dù trông ảnh có vẻ vẫn ổn trên màn hình nhỏ.
    """
    _, high = split(bgr, ipd, t)
    g = cv2.cvtColor(high, cv2.COLOR_BGR2GRAY) if high.ndim == 3 else high
    if mask is None:
        return float(np.mean(g * g))
    w = mask.astype(np.float32)
    s = float(w.sum())
    return float((g * g * w).sum() / s) if s > 0 else 0.0
