"""
Tông da và bóng dầu — bốn phép chạy trên MÀU chứ không trên KẾT CẤU.

=================================================================================================
VÌ SAO CẢ FILE NÀY LÀM VIỆC Ở Lab
=================================================================================================
Bốn phép ở đây đều là "sửa màu da mà không đụng vào bề mặt da". RGB không tách được hai thứ đó:
kéo một kênh RGB là vừa đổi màu vừa đổi sáng, và vừa đổi cả kết cấu. Lab tách sẵn:

    L*  sắc độ      — nơi bóng dầu, quầng thâm, radiance sống
    a*  đỏ ↔ lục    — mụn viêm, ửng hồng gò má, quầng thâm ám tím
    b*  vàng ↔ lam  — melanin, nhiệt màu, quầng thâm ám xanh

`unify` sửa a*/b* mà KHÔNG động vào L* — đó là toàn bộ khác biệt giữa "đều màu" và "đều sáng".
Làm đều sáng là việc của `dodgeburn.even()`; trộn hai việc vào một phép là cách chắc chắn để
làm phẳng khối của khuôn mặt.

=================================================================================================
HAI CHỖ PHẢI CHẶN CỨNG, KHÔNG CÓ NGOẠI LỆ
=================================================================================================
1. BÓNG DẦU chặn ở `t.shine_max` (0.85). Da thật LUÔN có phản xạ gương ở mũi, gò má, trán —
   đó là thứ nói cho mắt người biết bề mặt này ướt-ẩm-sống. Xoá sạch 100% thì mặt bệt như
   tượng sáp, và không bước nào ở sau chữa lại được vì thông tin đã mất hẳn.

2. QUẦNG THÂM chặn ở `undereye_max`. Vùng dưới mắt vốn TỐI HƠN gò má trên mọi khuôn mặt —
   đó là hốc mắt, là giải phẫu, không phải khuyết điểm. Kéo nó bằng đúng gò má là xoá mất
   hốc mắt và làm mặt trở nên phẳng lì.

=================================================================================================
NGƯỠNG THÍCH NGHI THAY VÌ NGƯỠNG TUYỆT ĐỐI
=================================================================================================
`t.shine_threshold` là SÀN TUYỆT ĐỐI, không phải điểm làm việc. Điểm làm việc thật được tính
từ chính vùng da của ảnh đó (phân vị `shine_base_pct` của độ sáng vùng da). Lý do giống hệt lý
do mọi bán kính đo theo IPD: đo trên bốn ảnh studio trong repo, trung vị độ sáng vùng da đã là
0.86 — một ngưỡng tuyệt đối 0.72 nhận nhầm 34–42% diện tích da là bóng dầu. Cùng ngưỡng đó trên
một ảnh thiếu sáng thì không nhận được gì. Ngưỡng tuyệt đối chỉ đúng với đúng một mức phơi sáng.

Ngưỡng bão hoà cũng vậy — tính theo trung vị bão hoà của chính vùng da đó, nên nó đúng cả trên
da rất sáng lẫn da rất tối, thay vì chỉ đúng trên loại da đã dùng để hiệu chỉnh.
"""

from __future__ import annotations

import dataclasses
import os
import threading

import cv2
import numpy as np

from .core import bipolar, blend, blur, feather, from_lab, guided, norm, px, to_lab
from .landmarks import Face
from .masks import MaskCache
# Nhập THEO TÊN RIÊNG chứ không `from .masks import body_skin`: file này đã có một hàm tên
# `unify_body` và một tham số tên `field`, và một cái tên trần `body_skin` ở scope module là
# thứ rất dễ bị che mất bởi một biến cục bộ cùng tên trong hàm tương lai. Tiền tố `masks_`
# nói ngay nó đến từ đâu.
from .masks import body_skin as masks_body_skin
from .masks import face_oval as masks_face_oval

# --------------------------------------------------------------------------------------
# Hằng số CHƯA CÓ trong tuning.py
#
# Đọc qua `_k()` chứ không viết thẳng vào công thức: ngày thêm trường tương ứng vào
# `EngineTuning`, module này tự dùng giá trị mới mà không phải sửa một dòng nào. Danh sách
# đầy đủ nằm ở `PENDING_KNOBS` dưới đây để Control Center biết còn thiếu gì.
# --------------------------------------------------------------------------------------

PENDING_KNOBS: dict[str, tuple[float, str, str]] = {
    # tên: (mặc định, đơn vị, giải thích)
    "shine_radius": (0.050, "ipd",
                     "Bán kính tách lớp low-frequency khi nén bóng dầu. Bóng dầu là mảng "
                     "sáng CỠ LỚN; dò trên lớp low để lỗ chân lông không bị tính là bóng."),
    "shine_base_pct": (60.0, "%",
                       "Phân vị độ sáng của vùng da dùng làm mức 'da khuếch tán'. Bóng dầu là "
                       "phần vượt LÊN TRÊN mức này."),
    "shine_span": (10.0, "L*",
                   "Vượt mức nền bao nhiêu L* thì tính là bóng dầu hoàn toàn. Chuyển tiếp mềm "
                   "để không sinh viền quanh đốm bóng."),
    "shine_sat_lo": (0.72, "×",
                     "Nhân với trung vị bão hoà của vùng da. Dưới mức này là phản xạ gương "
                     "thuần (ánh sáng nguồn, chưa nhuốm màu da) → tính 100% là bóng dầu."),
    "shine_sat_hi": (1.02, "×",
                     "Trên mức này là màu da khuếch tán bình thường → 0% là bóng dầu."),
    "shine_chroma_restore": (0.40, "",
                             "Bóng dầu làm BẠC màu da. Hạ sáng mà không trả màu lại thì ra "
                             "mảng xám. Tỉ lệ kéo a*/b* về trung vị da trong vùng bóng."),
    "shine_field_smooth": (0.35, "×",
                           "Nhân với `shine_radius`. Làm mượt TRƯỜNG NÉN trước khi trừ, để "
                           "phép trừ chỉ chứa tần số thấp và lỗ chân lông sống sót nguyên vẹn. "
                           "Guided filter bám biên rất tốt cho việc DÒ, nhưng chính vì bám "
                           "biên mà đầu ra của nó còn chứa tần số cao dọc cạnh mũi."),
    "undereye_max": (0.85, "",
                     "Chặn cứng mức xoá quầng thâm. Hốc mắt vốn tối hơn gò má — kéo bằng "
                     "đúng gò má là xoá mất hốc mắt, mặt thành phẳng lì."),
    "undereye_b_gain": (1.00, "",
                        "Tỉ lệ bù phần b* thiếu hụt. Quầng thâm ám xanh-tím nên b* ÂM so với "
                        "gò má; chỉ làm sáng mà không kéo b* lên thì ra vệt xám."),
    "undereye_l_floor": (0.25, "",
                        "Phần nâng sáng được phép chạy KHÔNG phụ thuộc sắc quầng. 0 nghĩa là "
                        "chỉ nâng đúng chỗ có cast lam-tím; 1 nghĩa là nâng đều cả vùng dưới "
                        "mắt — và đó chính là kiểu 'dán một lớp sáng lên hốc mắt' cần tránh. "
                        "Giữ thấp để hốc mắt còn khối; nâng lên nếu da đã đều màu sẵn mà vẫn "
                        "muốn mở sáng vùng này."),
    "undereye_a_gain": (0.45, "",
                        "Tỉ lệ bù a*. Yếu hơn b* vì quầng tím có a* CAO, quầng xanh có a* thấp "
                        "— kéo mạnh một chiều sẽ sai với một trong hai loại."),
    "undereye_cap": (16.0, "L*",
                     "TRẦN MỀM của phần L* được bù. Quầng thâm tối hơn gò má chừng 4–8 L*; "
                     "chỗ nào tối hơn 16 L* thì đó là hàng mi, khoé mắt hoặc bóng sống mũi "
                     "lọt vào rìa vùng — bù đủ chỗ đó là vẽ hai mảng sáng đè lên cấu trúc mắt."),
    "undereye_chroma_cap": (9.0, "a*/b*",
                            "Trần mềm cho phần a*/b* được bù, cùng lý do như `undereye_cap`. "
                            "Cao hơn trần L* vì quầng xanh nặng lệch b* tới 10 đơn vị, trong "
                            "khi thứ ta SỢ bù nhầm — hàng mi, khoé mắt — lệch chủ yếu ở L* chứ "
                            "không ở b*. Nới từ 6 lên 9 hạ sai lệch màu còn lại từ 7.75 xuống "
                            "7.11 dE trên bài thử quầng tổng hợp, đổi lấy 2.0→2.7 b* rò ra rìa."),
    "eyebag_cap": (11.0, "L*",
                   "Trần mềm của phần bóng đổ bọng mắt được bù. Bọng mắt là bóng NÔNG."),
    "eyebag_radius": (0.090, "ipd",
                      "Bán kính trường sáng dùng để làm phẳng bọng mắt. Lớn hơn bán kính quầng "
                      "thâm vì bọng là khối bóng đổ, không phải vết màu."),
    "eyebag_max": (0.75, "",
                   "Chặn mức làm phẳng bọng mắt. Bọng phẳng tuyệt đối là mất nếp mi dưới."),
    "eyebag_softness": (0.55, "",
                        "Độ mềm biên vùng dưới mắt khi xử lý bọng — nới rộng xuống dưới để "
                        "bắt được nếp gấp của bọng, vốn nằm thấp hơn ellipse quầng thâm."),
    "tone_temp_gain": (9.0, "b*",
                       "Biên độ dịch b* khi temperature = ±100. Ấm = b* dương (ngả vàng)."),
    "tone_tint_gain": (7.0, "a*",
                       "Biên độ dịch a* khi tint = ±100. Dương = ngả hồng-tím."),
    "radiance_gain": (10.0, "L*",
                      "Biên độ nâng L* vùng tối khi radiance = 100."),
    "radiance_lo": (0.30, "",
                    "L* chuẩn hoá — dưới mức này được nâng hết biên độ."),
    "radiance_hi": (0.85, "",
                    "Trên mức này không nâng. Vùng sáng mà nâng nữa là cháy."),
    "radiance_radius": (0.060, "ipd",
                        "Radiance chạy trên lớp low-frequency, nếu không thì nâng cả nhiễu và "
                        "lỗ chân lông lên theo."),
    "rosy_gain": (8.0, "a*",
                  "Biên độ thêm a* ở gò má khi rosy = ±100."),
    "unify_sample_pct": (50.0, "%",
                         "Phân vị dùng làm 'tông da đích' của unify. 50 = trung vị. Trung vị "
                         "chứ không phải trung bình: một vết đỏ lớn kéo lệch trung bình, còn "
                         "trung vị thì không."),
    "unify_body_strength": (0.75, "×",
                            "Phần chênh a*/b* giữa DA THÂN và KHUÔN MẶT được kéo lại khi thanh "
                            "ở 100. Không phải 1.0: kéo khít tuyệt đối là dán màu mặt lên cổ, "
                            "và cổ vốn LUÔN hơi khác mặt vì nó nằm trong bóng của cằm — người "
                            "xem đọc ra ngay khi hai vùng bằng nhau từng số."),
    "unify_body_cap": (12.0, "a*/b*",
                       "Trần MỀM của phần a*/b* được dịch mỗi pixel. Mask da thân dựng bằng "
                       "tông màu × model, và cả hai đều có thể liếm vào một mép áo hay một "
                       "món tóc; trần này giữ cho chỗ đó chỉ nhích chứ không bị nhuộm thành "
                       "màu da. Cùng lệ với `undereye_chroma_cap`."),
    "unify_body_feather": (0.10, "ipd",
                           "Làm mềm thêm biên mask da thân. Ranh giới cổ/cằm là chỗ hai mask "
                           "(mặt và thân) gặp nhau; biên cứng ở đó vẽ ra một đường ngang cổ, "
                           "đúng thứ nhìn ra ngay trên ảnh chân dung."),
    "submental_max": (0.70, "×",
                      "Phần thiếu hụt sáng ở bóng dưới cằm được bù lại khi Double Chin = 100. "
                      "Vế THỨ HAI của thanh Double Chin: vế thứ nhất kéo đường viền dưới cằm "
                      "lên (warp), nhưng cái người xem đọc ra 'cằm đôi' KHÔNG phải đường viền "
                      "mà là VỆT TỐI nằm giữa cằm và cổ. Kéo hình mà để nguyên vệt tối là bóp "
                      "xong vẫn còn cằm đôi, chỉ nhỏ hơn. Không phải 1.0: bù kín tuyệt đối là "
                      "cổ phẳng lì không còn bóng, tức đầu bị dán lên thân — cùng lệ với "
                      "`eyebag_max` (0.75) và `undereye_max` (0.85)."),
    "submental_cap": (10.0, "L*",
                      "Trần MỀM của phần L* được nâng mỗi pixel. Cổ áo, khuyên tai và tóc rủ "
                      "xuống cổ tối hơn tham chiếu 20–40 L*; bù đủ chỗ đó là vẽ một mảng sáng "
                      "đè lên chúng. Cùng lý do và cùng công thức với `undereye_cap`."),
    "submental_radius": (0.070, "ipd",
                         "Bán kính tách lớp low-frequency. Bóng dưới cằm là khối CỠ LỚN; đo "
                         "trên L* đầy đủ là nâng cả nhiễu lẫn lỗ chân lông vùng cổ lên theo."),
    "submental_top": (0.06, "ipd",
                      "Vành trên của vùng làm sáng, tính TỪ đáy viền mặt xuống. Bắt đầu ngay "
                      "dưới cằm chứ không ngay tại cằm: mép cằm là của các slider mặt."),
    "submental_reach": (0.42, "ipd",
                        "Vành dưới, cũng tính từ đáy viền mặt. Bóng cằm đôi tắt trong khoảng "
                        "này; rộng hơn là bắt đầu làm sáng cả cái cổ, và cổ sáng bằng mặt là "
                        "dán đầu lên thân."),
    "submental_ref_pct": (75.0, "%",
                          "Phân vị L* của chính vùng đó dùng làm mức đích. Cao (75) chứ không "
                          "phải trung vị: quá nửa vùng ĐANG nằm trong bóng, nên lấy trung vị "
                          "là lấy chính cái bóng làm đích và thanh trượt gần như không làm gì."),
}


def _k(t, name: str) -> float:
    """Đọc một núm, lấy mặc định ở `PENDING_KNOBS` nếu `EngineTuning` chưa có trường đó."""
    v = getattr(t, name, None)
    return float(PENDING_KNOBS[name][0] if v is None else v)


# --------------------------------------------------------------------------------------
# Tiện ích nội bộ
# --------------------------------------------------------------------------------------


def _smoothstep(x: np.ndarray, e0: float, e1: float) -> np.ndarray:
    """
    Chuyển tiếp mềm giữa hai ngưỡng. `e1` có thể NHỎ HƠN `e0` để ra đường giảm dần.

    Dùng smoothstep chứ không phải ngưỡng cứng ở mọi chỗ trong file này: một mask nhị phân
    trên vùng da sẽ để lại đường biên nhìn thấy được ngay cả khi hiệu ứng rất nhẹ, vì mắt
    người cực nhạy với đạo hàm bậc nhất đứt quãng trên một bề mặt trơn.
    """
    d = e1 - e0
    if abs(d) < 1e-9:
        return (x >= e0).astype(np.float32)
    s = np.clip((x - e0) / d, 0.0, 1.0)
    return (s * s * (3.0 - 2.0 * s)).astype(np.float32)


def _soft_cap(d: np.ndarray, cap: float) -> np.ndarray:
    """
    Bù thiếu hụt CÓ TRẦN MỀM: ≈ d khi d nhỏ, bão hoà dần về `cap` khi d lớn.

    Vì sao không kẹp cứng bằng `minimum(d, cap)`: chỗ d vượt cap sẽ có một đường gãy trong
    trường hiệu chỉnh, và đường gãy đó hiện ra thành viền nhìn thấy được ngay giữa vùng dưới
    mắt. Hàm mũ này có đạo hàm liên tục ở mọi điểm nên không có viền nào cả.

    Vì sao cần trần: mọi phép ở vùng dưới mắt đều có dạng "kéo về mức tham chiếu". Hàng mi,
    khoé mắt và bóng sống mũi lọt vào rìa vùng thì tối hơn tham chiếu 30–50 L*, và nếu bù đủ
    thì thuật toán sẽ vẽ hai mảng sáng đè lên chính cấu trúc của con mắt. Đo trên bốn ảnh mẫu
    trước khi có trần: sai lệch cực đại rò ra ngoài vùng lên tới 20.9 L*.
    """
    c = max(cap, 1e-6)
    return (c * (1.0 - np.exp(-np.maximum(d, 0.0) / c))).astype(np.float32)


def _stat(values: np.ndarray, weights: np.ndarray, pct: float) -> float:
    """
    Phân vị của `values` trên vùng `weights` cao.

    Lấy mẫu theo mask cứng (w > 0.5) thay vì phân vị có trọng số: phân vị có trọng số phải
    sắp xếp toàn bộ mảng 1.7 triệu phần tử kèm mảng trọng số song song, đắt hơn nhiều lần mà
    kết quả lệch dưới 0.2 L* trên cả bốn ảnh mẫu — vì rìa mềm của mask da chỉ chiếm vài phần
    trăm diện tích và nằm đối xứng quanh phân bố.
    """
    sel = values[weights > 0.5]
    if sel.size < 64:
        sel = values[weights > 0.05]
    if sel.size == 0:
        return float("nan")
    return float(np.percentile(sel, pct))


def _skin_zone(mc: MaskCache, *names: str, softness: float = 0.35) -> np.ndarray:
    """Hợp của nhiều vùng da. Dùng max chứ không phải cộng — cộng thì chỗ chồng lấn vượt 1."""
    out = mc.skin_region(names[0], softness)
    for n in names[1:]:
        out = np.maximum(out, mc.skin_region(n, softness))
    return out


def _frame_zone(mc: MaskCache, *names: str, softness: float = 0.35) -> np.ndarray:
    """
    Như `_skin_zone` nhưng vùng bám theo FACE FRAME (biên da đo được) thay vì oval giải phẫu.

    Vùng `cheek_*` thường tự tắt ở vòng oval mesh — vòng đó là CẤU TRÚC GIẢI PHẪU, trên mặt
    nghiêng nó lọt vào TRONG má bên xa camera (xem `MaskCache.frame_region`). Hiệu ứng nào
    phải phủ TỚI KHUNG MẶT THẬT (đường cyan "Face frame" trên overlay) thì lấy vùng ở đây;
    hiện chỉ Rosy dùng — má hồng dừng giữa má là má hồng cắt cụt, người dùng đã chỉ đúng chỗ.
    """
    out = mc.frame_region(names[0], softness)
    for n in names[1:]:
        out = np.maximum(out, mc.frame_region(n, softness))
    return out


# --------------------------------------------------------------------------------------
# Bóng dầu
# --------------------------------------------------------------------------------------


def _shine(bgr: np.ndarray, face: Face, t, mc: MaskCache):
    """
    Bản đồ bóng dầu (0..1), lớp L* tần số thấp và mức da khuếch tán — trả cả ba một lượt.

    HAI ĐIỀU KIỆN, NHÂN VỚI NHAU chứ không cộng:

      · SÁNG hơn mức da khuếch tán của chính khuôn mặt này (không phải một hằng số tuyệt đối),
        đo trên lớp low-frequency để lỗ chân lông và sợi tóc không bị tính là bóng.
      · BÃO HOÀ THẤP hơn mức bão hoà của chính vùng da này.

    Điều kiện thứ hai mới là điều kiện phân biệt thật, và nó là vật lý chứ không phải mẹo:
    phản xạ gương trên màng dầu trả lại ÁNH SÁNG NGUỒN gần như nguyên vẹn, chưa đi qua lớp
    melanin, nên nó nhạt màu. Còn một vùng da chỉ đơn thuần được chiếu sáng mạnh thì vẫn giữ
    nguyên sắc da. Bỏ điều kiện bão hoà là mọi vùng má hứng sáng đều bị hạ xuống, và khuôn mặt
    mất hết khối.

    Trả về `lab`, `L_low` và `base` cùng lúc vì `reduce_shine` cần đúng ba thứ đó. Tính lại
    chúng ở hàm kia là chạy guided filter bán kính lớn hai lần trên cùng một ảnh (27 ms/lượt
    ở proxy 1600px) cộng thêm một lượt chuyển Lab thừa (9.5 ms).
    """
    skin = mc.skin
    lab = to_lab(bgr)
    L = lab[:, :, 0]

    r = px(face.ipd, _k(t, "shine_radius"))
    # guided chứ không phải Gaussian: cạnh mũi và viền môi là nơi có bóng dầu mạnh nhất, và
    # Gaussian sẽ kéo phần tối bên kia cạnh vào làm mức nền tụt xuống → nhận nhầm cả cạnh.
    # Ảnh dẫn đường đưa về thang 0..1 để `fs_guided_eps` giữ nguyên ý nghĩa như ở freqsep.
    L_low = guided(L, L * np.float32(0.01), r, t.fs_guided_eps)

    hsv = cv2.cvtColor(np.clip(bgr, 0, 1), cv2.COLOR_BGR2HSV)
    S_low = blur(hsv[:, :, 1], r)

    base = _stat(L_low, skin, _k(t, "shine_base_pct"))
    s_med = _stat(S_low, skin, 50.0)
    if not np.isfinite(base) or not np.isfinite(s_med):
        return np.zeros(bgr.shape[:2], np.float32), lab, L_low, 100.0

    w_lum = _smoothstep(L_low, base, base + _k(t, "shine_span"))
    # Sàn tuyệt đối: dù ngưỡng thích nghi có tụt tới đâu cũng không coi vùng tối là bóng dầu.
    floor = t.shine_threshold * 100.0
    w_lum = w_lum * _smoothstep(L_low, floor - 6.0, floor)

    w_sat = _smoothstep(S_low, s_med * _k(t, "shine_sat_hi"), s_med * _k(t, "shine_sat_lo"))

    zone = _skin_zone(mc, "tzone", "cheek_l", "cheek_r", "nose", "chin")
    w = w_lum * w_sat * zone
    return np.clip(feather(w, px(face.ipd, 0.020)), 0, 1), lab, L_low, base


def shine_map(bgr: np.ndarray, face: Face, t, mc: MaskCache) -> np.ndarray:
    """Chỉ bản đồ bóng dầu — để đo được và để UI vẽ overlay được."""
    return _shine(bgr, face, t, mc)[0]


# --------------------------------------------------------------------------------------
# SHINE ΔLab LAYER — track A tier 3, the first "cheap and safe" precomputed layer
#
# ALL the expensive part of `reduce_shine` ignores `amount`: `_shine` (large-radius guided filter
# + to_lab + HSV + two percentiles), then `excess` (one more blur), then `a_med`/`b_med`. Amount
# enters only from `strength = amount · shine_max` on — cheap element-wise ops. The memo keeps
# exactly the amount-free part; the TAIL re-runs every op VERBATIM on the memoised arrays, so a hit
# is BIT-identical to the uncached path (not "within 0.0001/255" as a pure ΔLab reconstruction
# would be — max|Δ| == 0.0 on 3 photos × 4 slider levels, see tests/test_layer_cache.py). Same
# machine @1600, p50 over a 16-frame drag: stage 90.4–96.3 ms → warm 30.4–34.4 ms (2.6–3.1×; the rest
# is the from_lab tail + blend + element-wise ops — all amount-dependent, not memoisable).
#
# EXPIRY RULES — three sides; missing one gives a SILENTLY stale image:
#   · STAGE INPUT: compared BYTE BY BYTE with the memoised copy (`color._DoanMemo` pattern —
#     dragging any slider EARLIER in the pipeline changes bytes ⇒ miss, full recompute; same
#     history ⇒ same bytes ⇒ hit). Never compare `id()`: the pipeline allocates new arrays per frame.
#   · PARAMETERS: the key captures ALL of `EngineTuning` via `dataclasses.astuple` (every `_k` knob
#     read — shine_radius/base_pct/span/sat_lo/sat_hi/threshold/field_smooth/chroma_restore — is in
#     it or in PENDING_KNOBS as a module constant; over-capturing can only cause a needless miss,
#     never a wrong hit). `p.reduce_shine` is deliberately NOT in the key — amount multiplies AFTER
#     the memo.
#   · FACE: pts + oval + both irises, byte-compared — mask/zone/ipd all derive from them.
# The two later sliders of the same group (`dark_circles`/`eye_bags`, a known NON-independent pair)
# read nothing from this memo and read this stage's OUTPUT — dragging them must not and does not
# invalidate the layer, because they sit after it and this stage's input does not change.
# --------------------------------------------------------------------------------------

#: Công tắc chung của track A: `RETOUCH_NO_LAYER_CACHE=1` tắt CẢ lớp bóng dầu lẫn lớp
#: wrinkle (wrinkle.py đọc cùng tên biến) — cùng khuôn RETOUCH_NO_COLOR_MEMO/FIELD_MEMO.
_LAYER_OFF = os.environ.get("RETOUCH_NO_LAYER_CACHE") == "1"

#: Trần khổ được memo — cùng con số với `noise._FIELD_MEMO_MAX_PX`: preview ≤1600 lọt,
#: khổ xuất 45 MP đi đường cũ (xuất chạy một lần, memo không cứu gì mà RAM thì nổ).
_LAYER_MAX_PX = 2_300_000


class _ShineMemo:
    """Một ô memo K=1 — khuôn y hệt `color._DoanMemo`.

    TỪ 10/08/2026 (UNIFY PHA 3): MỖI PHIÊN MỘT Ô (`pipeline.OMemoPhien`); ô module dưới đây
    còn lại là Ô DỰ BỊ cho đường xuất/tile/test. Xem `tao_memo`.
    """

    __slots__ = ("lock", "src", "key", "lop")

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.src: np.ndarray | None = None    # bản sao ảnh vào tầng, chỉ-đọc
        self.key: tuple | None = None
        self.lop: tuple | None = None         # (w, lab, base, excess, a_med, b_med)

    def clear(self) -> None:
        """Nhả ô. `pipeline` gọi khi phiên mất quyền giữ hoặc bị đuổi."""
        with self.lock:
            self.src = self.key = self.lop = None


#: Ô DỰ BỊ TOÀN-TIẾN-TRÌNH — chỗ ở cũ. `tests/test_layer_cache.py` soi thẳng vào nó, và
#: đường xuất/tile/bench (không có `Session`) vẫn dùng nó y như trước PHA 3.
_SHINE_MEMO = _ShineMemo()


def tao_memo() -> _ShineMemo:
    """Ô memo RIÊNG cho một phiên (UNIFY PHA 3 — `pipeline.OMemoPhien` gọi).

    Lý do dời chỗ ở giống hệt `color.tao_memo`: một ô cho cả tiến trình nghĩa là ảnh B liếc
    qua là ô của ảnh A chết, và tầng nháp 600 xen giữa tầng nét 1600 cũng vậy — hai kịch bản
    T1/T2 đã đo. Vòng đời gắn `Session`: phiên bị LRU đuổi thì ô đi theo.
    """
    return _ShineMemo()


def _khoa_doc(a: np.ndarray) -> np.ndarray:
    a.setflags(write=False)
    return a


def _shine_key(face: Face, t) -> tuple:
    """Phần khoá NGOÀI ảnh: hình học khuôn mặt + toàn bộ tuning. Amount KHÔNG vào đây."""
    return (face.pts.tobytes(), face.oval.tobytes(),
            face.eye_l.tobytes(), face.eye_r.tobytes(), dataclasses.astuple(t))


def _shine_lop(bgr: np.ndarray, face: Face, t, mc: MaskCache) -> tuple:
    """
    Phần KHÔNG phụ thuộc amount của `reduce_shine`, NGUYÊN VĂN từng phép từ thân cũ —
    đó là điều kiện trùng bit của memo. Trả (w, lab, base, excess, a_med, b_med);
    `excess is None` nghĩa là «không có bóng dầu» (w.max ≤ 1e-4), đuôi trả nguyên ảnh.
    """
    w, lab, L_low, base = _shine(bgr, face, t, mc)
    if float(w.max()) <= 1e-4:
        return (w, lab, base, None, 0.0, 0.0)

    excess = np.maximum(L_low - base, 0.0)
    # Làm mượt TRƯỜNG NÉN lần cuối. Guided filter bám biên — tốt cho việc DÒ, nhưng đầu ra
    # của nó còn chứa tần số cao dọc cạnh mũi, và trừ thẳng cái đó đi là bào mất kết cấu ở
    # đúng chỗ vừa xử lý. Đo trên bốn ảnh: không có bước này, biên độ high-frequency trong
    # vùng bóng tụt 15–25% ở slider 100.
    excess = blur(excess, px(face.ipd, _k(t, "shine_radius") * _k(t, "shine_field_smooth")))

    a_med = _stat(lab[:, :, 1], mc.skin, 50.0)
    b_med = _stat(lab[:, :, 2], mc.skin, 50.0)
    return (w, lab, base, excess, a_med, b_med)


def _shine_lop_qua_memo(bgr: np.ndarray, face: Face, t, mc: MaskCache,
                        memo: "_ShineMemo | None" = None,
                        tier: tuple | None = None) -> tuple:
    """Lớp bóng dầu đi qua memo. Mảng trả ra CHỈ-ĐỌC khi đến từ memo — đuôi không ghi vào.

    `memo`/`tier` (UNIFY PHA 3): ô của PHIÊN gọi + nhãn tầng. None ⇒ ô dự bị module, tức
    đúng hành vi cũ. `tier` vào khoá là bảo hiểm cho ô DỰ BỊ (nhiều tầng dùng chung một ô);
    với ô theo phiên nó là hằng, chỉ tốn một phần tử trong phép so `==`.
    """
    if (_LAYER_OFF or bgr.shape[0] * bgr.shape[1] > _LAYER_MAX_PX
            or not bgr.flags.c_contiguous):
        return _shine_lop(bgr, face, t, mc)

    key = _shine_key(face, t) + (tier,)
    m = memo if memo is not None else _SHINE_MEMO
    with m.lock:
        s = m.src
        if (m.lop is not None and m.key == key and s is not None
                and s.shape == bgr.shape and s.dtype == bgr.dtype
                and bool((s.view(np.uint8) == bgr.view(np.uint8)).all())):
            return m.lop
        # Nguồn/khoá đổi: thay ô ngay dưới khoá, tính NGOÀI khoá (60–90 ms — cầm khoá suốt
        # là hai phiên render bóp cổ nhau, cùng lý do với `color._doan_qua_memo`).
        src_snap = _khoa_doc(bgr.copy())
        m.src = src_snap
        m.key = None
        m.lop = None

    lop = _shine_lop(bgr, face, t, mc)
    for a in lop:
        if isinstance(a, np.ndarray):
            _khoa_doc(a)
    with m.lock:
        if m.src is src_snap:
            m.key = key
            m.lop = lop
    return lop


def reduce_shine(bgr: np.ndarray, face: Face, p, t, mc: MaskCache,
                 memo: "_ShineMemo | None" = None,
                 tier: tuple | None = None) -> np.ndarray:
    """
    Giảm bóng dầu — nén phần sáng VƯỢT NGƯỠNG ở lớp low-frequency, giữ nguyên lớp high.

    Cách làm: lượng hạ xuống được tính TỪ lớp low-frequency (`L_low - base`) rồi trừ thẳng
    vào `L` đầy đủ. Về mặt đại số điều đó tương đương sửa lớp low rồi cộng lại lớp high
    nguyên vẹn — nhưng không phải cấp phát và cộng lại hai mảng lớn. Lỗ chân lông trong vùng
    bóng vì vậy còn nguyên biên độ; nếu nén thẳng trên `L` thì đốm bóng nào cũng bị san phẳng
    cả kết cấu và để lại một mảng nhựa.

    Trả màu: bóng dầu làm bạc màu da, nên sau khi hạ sáng phải kéo a*/b* về trung vị da,
    nếu không vùng vừa xử lý sẽ thành mảng xám giữa khuôn mặt hồng.

    Từ 06/08: phần không-đọc-amount đi qua `_SHINE_MEMO` (xem khối chú thích trên) — kéo
    thanh Reduce Shine chỉ còn trả cái đuôi dưới đây. Đuôi giữ NGUYÊN VĂN từng phép của
    bản cũ: đó là điều kiện trùng bit, sửa một phép ở đây là phải đo lại từ đầu.

    `memo`/`tier` (UNIFY PHA 3): ô của phiên gọi + nhãn tầng — chỉ `pipeline._portrait`
    truyền. Bỏ trống là ô dự bị module, tức đúng hành vi cũ từng bit.
    """
    amount = norm(getattr(p, "reduce_shine", 0.0))
    if amount <= 0:
        return bgr

    w, lab, base, excess, a_med, b_med = _shine_lop_qua_memo(bgr, face, t, mc, memo, tier)
    if excess is None:
        return bgr

    L, a, b = lab[:, :, 0], lab[:, :, 1], lab[:, :, 2]

    # CHẶN CỨNG: dù slider có ở 100 thì cũng chỉ lấy đi `shine_max` phần vượt ngưỡng.
    strength = amount * t.shine_max

    # CHẶN CỨNG LẦN HAI, trên TỪNG PIXEL. Bước làm mượt `excess` (giờ nằm trong `_shine_lop`)
    # trải trường nén của một đốm bóng nhỏ sang các pixel lân cận tối hơn, nên tỉ lệ nén thực
    # tế ở rìa đốm có thể vượt `shine_max` — đo được 1.56 trên ảnh mẫu 0 khi chỉ dựa vào
    # `strength`. Kẹp theo phần vượt ngưỡng của CHÍNH pixel đó biến trần thành một bất đẳng
    # thức đúng ở mọi pixel: không pixel nào bị lấy đi quá `shine_max` phần sáng vượt trên
    # mức da khuếch tán, nên mọi đốm bóng luôn còn lại ít nhất 15% — đó là thứ giữ cho da
    # còn trông là da.
    red = np.minimum(excess * w, np.maximum(L - base, 0.0)) * strength

    out = lab.copy()
    out[:, :, 0] = L - red

    cr = _k(t, "shine_chroma_restore") * strength * w
    if np.isfinite(a_med) and np.isfinite(b_med):
        out[:, :, 1] = a + (a_med - a) * cr
        out[:, :, 2] = b + (b_med - b) * cr

    return blend(bgr, from_lab(out), mc.protect, 1.0)


# --------------------------------------------------------------------------------------
# Quầng thâm và bọng mắt
# --------------------------------------------------------------------------------------


def dark_circles(bgr: np.ndarray, face: Face, p, t, mc: MaskCache) -> np.ndarray:
    """
    Quầng thâm (`p.dark_circles`) và bọng mắt (`p.eye_bags`) — hai khuyết điểm KHÁC NHAU.

    QUẦNG THÂM là một khuyết điểm MÀU: máu tĩnh mạch dưới lớp da mỏng nhất trên cơ thể ánh
    lên xanh-tím. Trong Lab nó biểu hiện là b* ÂM hơn gò má (xanh) kèm L* thấp hơn. Chỉ nâng
    L* mà không kéo b* lên là sai lầm kinh điển: kết quả ra một vệt XÁM sáng, trông còn giả
    hơn quầng thâm ban đầu, vì mắt người đọc "sáng nhưng không có sắc da" là "đã bị chỉnh".
    Tham chiếu lấy từ chính gò má của người đó chứ không phải một màu định sẵn.

    BỌNG MẮT là một khuyết điểm HÌNH KHỐI: túi mỡ nhô ra tạo bóng đổ ở nếp gấp dưới nó. Không
    có sắc nào để sửa, nên xử lý bằng cách làm phẳng TRƯỜNG SÁNG tần số thấp trong vùng —
    tức là bù đúng phần bóng đổ, giữ nguyên toàn bộ kết cấu và hàng mi dưới.

    Cả hai đều chặn ở mức tối đa: hốc mắt tối hơn gò má là GIẢI PHẪU. Xoá bằng đúng gò má là
    làm mất hốc mắt, và khuôn mặt trở nên phẳng như dán decal.
    """
    dc = norm(getattr(p, "dark_circles", 0.0))
    eb = norm(getattr(p, "eye_bags", 0.0))
    if dc <= 0 and eb <= 0:
        return bgr

    lab = to_lab(bgr)
    out = lab.copy()
    cheek = _skin_zone(mc, "cheek_l", "cheek_r")

    # ---- Quầng thâm: sửa MÀU, tham chiếu là gò má của chính người đó ---------------
    if dc > 0:
        under = _skin_zone(mc, "undereye_l", "undereye_r")
        # Phân vị 60 chứ không phải trung vị: đích là phần SÁNG của gò má, nhưng không phải
        # phần sáng nhất — nhắm vào cực đại sẽ kéo vùng dưới mắt vượt cả gò má.
        L_ref = _stat(lab[:, :, 0], cheek, 60.0)
        a_ref = _stat(lab[:, :, 1], cheek, 50.0)
        b_ref = _stat(lab[:, :, 2], cheek, 50.0)
        if np.isfinite(L_ref):
            s = dc * _k(t, "undereye_max") * under
            cap, ccap = _k(t, "undereye_cap"), _k(t, "undereye_chroma_cap")

            # ---- Sửa MÀU trước, vì đó mới là bản chất của quầng thâm --------------------
            db = _soft_cap(b_ref - lab[:, :, 2], ccap)
            # a* kéo HAI CHIỀU: quầng tím có a* CAO, quầng xanh có a* THẤP. Một chiều duy
            # nhất sẽ làm loại còn lại tệ đi. Trần áp riêng cho từng chiều.
            da_raw = lab[:, :, 1] - a_ref
            da = _soft_cap(-da_raw, ccap) - _soft_cap(da_raw, ccap)
            out[:, :, 2] = lab[:, :, 2] + db * s * _k(t, "undereye_b_gain")
            out[:, :, 1] = lab[:, :, 1] + da * s * _k(t, "undereye_a_gain")

            # ---- Rồi mới nâng SÁNG, và chỉ ở nơi thật sự có sắc quầng -------------------
            # Đây là chỗ bản trước sai. Nó nâng L* trên TOÀN vùng dưới mắt cho bằng gò má, nên
            # kết quả đúng như mô tả của người dùng: một lớp sáng dán đè lên hốc mắt. Vùng
            # dưới mắt tối hơn gò má là GIẢI PHẪU — đó là hốc mắt, không phải khuyết điểm — nên
            # san phẳng nó đi là làm mất khối và mặt trở nên bẹt.
            #
            # Quầng thâm THẬT là máu tĩnh mạch ánh qua da mỏng, và nó luôn đi kèm sắc lam-tím.
            # Nên phần nâng sáng ở đây bị GATE bởi chính lượng sắc vừa phải bù: chỗ nào có cast
            # lam-tím thì nâng, chỗ nào chỉ đơn giản là tối do đổ bóng thì để nguyên. Bọng mắt
            # đã có `eye_bags` lo phần bóng đổ, bằng cách làm phẳng trường sáng tần số thấp —
            # hai thanh trượt vì thế làm hai việc khác nhau thật sự.
            cast = np.clip(np.hypot(da, db) / max(ccap, 1e-6), 0.0, 1.0)
            gate = _k(t, "undereye_l_floor") + (1.0 - _k(t, "undereye_l_floor")) * cast
            out[:, :, 0] = lab[:, :, 0] + _soft_cap(L_ref - lab[:, :, 0], cap) * s * gate

    # ---- Bọng mắt: sửa KHỐI, làm phẳng trường sáng tần số thấp ---------------------
    if eb > 0:
        soft = _k(t, "eyebag_softness")
        bag = _skin_zone(mc, "undereye_l", "undereye_r", softness=soft)
        Lb = out[:, :, 0]
        r = px(face.ipd, _k(t, "eyebag_radius"))
        L_low = blur(Lb, r)
        ref = _stat(L_low, bag, 65.0)
        if np.isfinite(ref):
            # Trần mềm ở đây quan trọng hơn cả ở quầng thâm: vùng đã nới rộng chạm tới hàng
            # mi và cánh mũi, và trước khi có trần phép này nâng tới 20.9 L* ở đó.
            lift = _soft_cap(ref - L_low, _k(t, "eyebag_cap")) * (eb * _k(t, "eyebag_max")) * bag
            out[:, :, 0] = Lb + lift

    return blend(bgr, from_lab(out), mc.protect, 1.0)


# --------------------------------------------------------------------------------------
# Đều tông
# --------------------------------------------------------------------------------------


def unify(bgr: np.ndarray, face: Face, p, t, mc: MaskCache) -> np.ndarray:
    """
    Kéo tông da về trung vị — ĐỀU MÀU, KHÔNG ĐỀU SÁNG.

    L* KHÔNG BỊ ĐỘNG TỚI, và đó là quyết định quan trọng nhất của hàm này. Sự không đều của
    L* trên khuôn mặt chính là KHỐI: sống mũi sáng, hõm má tối, quai hàm đổ bóng. Kéo L* về
    trung vị là xoá khối, và khuôn mặt lập tức trông như một hình cắt dán. Việc làm đều sắc
    độ có kiểm soát là của `dodgeburn.even()`, nơi nó chạy trên mảng loang bán kính lớn chứ
    không phải trên toàn bộ độ lệch.

    Cái được sửa ở đây là loang MÀU: mảng ửng đỏ ở cánh mũi và quanh miệng (a* cao), mảng
    ngả vàng ở trán và quai hàm (b* cao), quầng xám quanh miệng. Kéo a*/b* về trung vị làm
    những mảng đó biến mất mà không đụng một chút nào vào hình khối.

    Đích là TRUNG VỊ chứ không phải trung bình: một vết ửng đỏ lớn kéo lệch trung bình và
    khiến cả khuôn mặt bị kéo theo nó; trung vị miễn nhiễm với chuyện đó.
    """
    amount = norm(getattr(p, "unify_face", 0.0))
    if amount <= 0:
        return bgr

    skin = mc.skin
    lab = to_lab(bgr)
    pct = _k(t, "unify_sample_pct")
    a_med = _stat(lab[:, :, 1], skin, pct)
    b_med = _stat(lab[:, :, 2], skin, pct)
    if not np.isfinite(a_med) or not np.isfinite(b_med):
        return bgr

    s = amount * t.unify_strength
    out = lab.copy()
    out[:, :, 1] = lab[:, :, 1] + (a_med - lab[:, :, 1]) * s
    out[:, :, 2] = lab[:, :, 2] + (b_med - lab[:, :, 2]) * s
    # L* giữ nguyên — xem docstring.

    return blend(bgr, from_lab(out), skin, 1.0)


# --------------------------------------------------------------------------------------
# Đều tông DA THÂN — cổ, vai, ngực, tay
# --------------------------------------------------------------------------------------
#
# NGƯỜI DÙNG THẤY GÌ: cổ và vai hết đỏ/vàng hơn mặt, hết cái vệt ranh giới ngay dưới cằm mà ai
# cũng nhìn ra trên ảnh bán thân.
#
# ------------------------------------------------------------------------------------------------
# VÌ SAO ĐÂY LÀ MỘT HÀM RIÊNG CHỨ KHÔNG PHẢI `unify()` VỚI MỘT MASK KHÁC
# ------------------------------------------------------------------------------------------------
# Ba khác biệt, và cả ba đều là bản chất:
#
#  1. KHỔ. Mọi stage chân dung khác chạy trên MẢNH CẮT quanh mặt (0.55 IPD lề). Cổ, vai và tay
#     nằm NGOÀI mảnh đó — chạy `unify()` với mask thân trên mảnh cắt là sửa được đúng cái vành
#     cổ sát cằm rồi dừng, để lại một đường ngang. Hàm này chạy trên KHUNG ĐẦY ĐỦ, cùng lệ với
#     `makeup.apply_hair` và nhánh tóc bay của `strayhair`.
#
#  2. ĐÍCH. `unify()` kéo về trung vị CỦA CHÍNH VÙNG ĐÓ — nó làm ĐỀU. Ở đây đích là trung vị của
#     KHUÔN MẶT: việc cần làm không phải "cổ đều màu" mà "cổ khớp mặt". Đó là toàn bộ lý do nút
#     này tồn tại — nền makeup, kem chống nắng và một cái cằm đổ bóng làm mặt và cổ lệch tông,
#     và không thanh trượt nào khác trong app đọc được CẢ HAI vùng để mà so.
#     Kéo về một đích chung cũng đã làm đều luôn phần loang trong chính vùng thân, nên hàm này
#     được cả hai việc bằng một phép.
#
#  3. NGUỒN MASK. Không có landmark nào dưới cằm. Mask là `masks.body_skin` = tông da × lớp
#     body-skin của segmenter, TRỪ đi mọi khuôn mặt — xem docstring hàm đó cho lý do bắt buộc
#     phải có cổng model (vành mũ vàng từng bị nhận là "cổ").
#
# GIỮ NGUYÊN L*, y như `unify()`. Cổ TỐI HƠN mặt là bóng đổ của cằm, tức hình khối thật; kéo L*
# bằng nhau là làm phẳng cả cái cổ và dán đầu lên thân. Hệ quả phải nói thẳng: ảnh mà mặt và
# thân lệch nhau chủ yếu ở ĐỘ SÁNG (đèn key chỉ đánh vào mặt) thì thanh này sửa được sắc chứ
# không sửa được sáng — phần đó là việc của đèn, hoặc của một thanh khác chưa có.


def body_zone(bgr: np.ndarray, faces, t, field=None, cache: dict | None = None):
    """
    Mask DA THÂN ở khổ khung đầy đủ, hoặc None khi không dựng được.

    Phơi ra riêng để đo được và để UI vẽ overlay được — cùng lệ với `shine_map`. `field` là
    `segment.SkinField` của chính tấm ảnh này (Session giữ sẵn một cái); thiếu nó thì
    `masks.body_skin` lùi về đường tông màu thuần, kém chọn lọc hơn nhưng không sập.

    `cache` LÀ BẮT BUỘC TRÊN ĐƯỜNG PREVIEW, không phải tuỳ chọn hiệu năng. Mask này chỉ phụ
    thuộc ẢNH + khuôn mặt — luật số 3 của dự án — nhưng nó KHÔNG rẻ: `skin_tone` + phép mở hình
    thái + `field.alpha` (guided filter ở lưới 1024) + oval mặt + feather, đo được ~110 ms ở
    1600px. Không nhớ lại thì mỗi nấc kéo thanh trả trọn ngần ấy, tức thanh này một mình ăn hết
    ngân sách ~100 ms của một khung preview. Ghi cả `None` để ảnh không dựng được mask không bị
    thử lại mỗi khung — cùng lệ với `makeup.hair_alpha`.
    """
    key = "skintone:body_zone"
    if cache is not None and key in cache:
        return cache[key]

    out = None
    if bgr is not None and faces:
        try:
            m = masks_body_skin(bgr, list(faces), field=field)
        except Exception:
            m = None
        if m is not None:
            ipd = float(faces[0].ipd)
            m = feather(np.asarray(m, np.float32),
                        px(ipd, _k(t, "unify_body_feather"), minimum=3))
            out = m if float(m.max(initial=0.0)) > 1e-3 else None

    if cache is not None:
        cache[key] = out
    return out


def unify_body(bgr: np.ndarray, faces, p, t, field=None,
               face_masks=None, cache: dict | None = None) -> np.ndarray:
    """
    Kéo tông DA THÂN về tông KHUÔN MẶT. `unify_body` = 0 ⇒ trả ĐÚNG mảng vào, không copy.

    `faces` ở toạ độ KHUNG ĐẦY ĐỦ. `face_masks` là danh sách mask da mặt (cùng khổ khung) dùng
    để đo tông đích; thiếu thì hàm tự lấy mẫu trong vòng oval của từng khuôn mặt — kém chính
    xác hơn (lấy cả môi, mày, mắt) nên đường pipeline luôn truyền.

    Nhiều mặt trong một khung: lấy MỘT tông đích chung, đo trên hợp các vùng mặt. Một tông đích
    cho mỗi người là chia thân theo người, mà không có mốc nào để chia — và hai người trong một
    tấm studio gần như luôn dưới cùng một bộ đèn.
    """
    amount = norm(getattr(p, "unify_body", 0.0))
    if amount <= 0.0 or not faces:
        return bgr

    body = body_zone(bgr, faces, t, field, cache=cache)
    if body is None:
        return bgr

    lab = to_lab(bgr)
    a_ch, b_ch = lab[:, :, 1], lab[:, :, 2]

    # ── tông ĐÍCH: đo trên da MẶT ────────────────────────────────────────────────────────
    face_m = None
    for fm in (face_masks or []):
        fm = np.asarray(fm, np.float32)
        if fm.shape[:2] != bgr.shape[:2]:
            continue
        face_m = fm if face_m is None else np.maximum(face_m, fm)
    if face_m is None:
        face_m = np.zeros(bgr.shape[:2], np.float32)
        for f in faces:
            face_m = np.maximum(face_m, masks_face_oval(bgr.shape[:2], f))
    pct = _k(t, "unify_sample_pct")
    a_t = _stat(a_ch, face_m, pct)
    b_t = _stat(b_ch, face_m, pct)
    if not np.isfinite(a_t) or not np.isfinite(b_t):
        return bgr

    s = amount * _k(t, "unify_body_strength")
    cap = _k(t, "unify_body_cap")
    # Trần MỀM có DẤU: `_soft_cap` chỉ nhận phần dương, nên tách dấu ra rồi gắn lại. Không có
    # trần thì một mép áo lọt vào mask bị dịch cả chục đơn vị a* và biến thành màu da.
    da = np.sign(a_t - a_ch) * _soft_cap(np.abs(a_t - a_ch), cap)
    db = np.sign(b_t - b_ch) * _soft_cap(np.abs(b_t - b_ch), cap)

    out = lab.copy()
    out[:, :, 1] = a_ch + da * s
    out[:, :, 2] = b_ch + db * s
    # L* giữ nguyên — xem khối ghi chú ở trên.
    return blend(bgr, from_lab(out), body, 1.0)


# --------------------------------------------------------------------------------------
# Bóng đổ dưới cằm — vế THỨ HAI của thanh Double Chin
# --------------------------------------------------------------------------------------
#
# NGƯỜI DÙNG THẤY GÌ: kéo Double Chin thì cái ngấn dưới cằm vừa được kéo gọn LẠI VỪA mờ đi,
# thay vì chỉ gọn lại mà vệt tối vẫn nằm nguyên đó.
#
# ------------------------------------------------------------------------------------------------
# VÌ SAO WARP KHÔNG ĐỦ — ĐÂY LÀ CHỖ NỬA VIỆC CÒN LẠI
# ------------------------------------------------------------------------------------------------
# `reshape.SLIDERS["double_chin"]` kéo đường viền dưới cằm LÊN, và `reshape.py` đã ghi thẳng
# trong chú thích của dòng đó: "Chỉ warp là chưa đủ — bóng đổ dưới cằm vẫn còn; pipeline kết hợp
# thêm một lượt dodge". Lượt dodge ấy chưa từng tồn tại cho tới đây.
#
# Lý do nó cần thiết là lý do THỊ GIÁC, không phải hình học: trong một tấm ảnh 2D, cái người xem
# đọc ra thành "cằm đôi" không phải một đường viền mà là một VỆT TỐI nằm ngang giữa cằm và cổ.
# Kéo hình cho gọn mà để nguyên vệt tối thì mắt vẫn đọc ra ngấn — chỉ là ngấn nhỏ hơn.
#
# ------------------------------------------------------------------------------------------------
# CHỈ CHẠY MỘT CHIỀU
# ------------------------------------------------------------------------------------------------
# `double_chin` là bipolar. Chiều DƯƠNG = làm gọn ⇒ làm sáng bóng, đúng như trên. Chiều ÂM =
# người dùng cố ý làm đầy đặn hơn, và một cái cằm đầy đặn hơn thì PHẢI có bóng của nó — làm sáng
# ở đó là vẽ ra một cái cổ phát sáng. Chiều âm giữ nguyên ảnh, từng bit.
#
# ------------------------------------------------------------------------------------------------
# VÌ SAO Ở FILE NÀY CHỨ KHÔNG Ở `dodgeburn.py`
# ------------------------------------------------------------------------------------------------
# `dodgeburn` làm KHỐI của khuôn mặt theo bản đồ vùng giải phẫu (vùng T, tam giác dưới mắt) và
# mọi thứ trong đó cắt theo viền mặt. Phép này làm việc NGOÀI viền mặt, trên da THÂN, và nó là
# một phép "kéo về mức tham chiếu có trần mềm" — đúng khuôn mẫu của `dark_circles`/`eye_bags`
# ngay trên, dùng lại nguyên `_soft_cap` và `_stat` của file này.


def submental_zone(mc: MaskCache, t) -> np.ndarray:
    """
    Vùng bóng đổ dưới cằm — dải NGANG ngay dưới đáy viền mặt, giao với da THÂN.

    Nguồn là `mc.body_region("neck")`: mask da NGOÀI mặt, đã trừ da mặt và đã qua cổng model —
    xem docstring của nó cho lý do bắt buộc (mask da MẶT trả 0.000 tại lõi cổ, nên
    `skin_region("neck")` biến mọi slider vùng cổ thành no-op). Ellipse cổ phủ tới hơn 1 IPD
    dưới cằm, nên nhân thêm một CỬA SỔ DỌC: bóng cằm đôi sống ở dải 0.06–0.42 IPD dưới đáy viền
    mặt, và làm sáng cả cái cổ là chuyện khác hẳn.
    """
    neck = mc.body_region("neck")
    _, v = mc.grid
    f = mc.face
    bottom = float(np.asarray(f.to_canonical(f.oval))[:, 1].max())
    top = bottom + _k(t, "submental_top")
    far = bottom + _k(t, "submental_reach")
    # Lên mềm ở mép trên, xuống mềm ở mép dưới — hai smoothstep nhân nhau. Cắt cứng ở một trong
    # hai đầu là vẽ ra một đường ngang chạy vòng quanh cổ.
    win = _smoothstep(v, top - 0.05, top) * _smoothstep(v, far, far - 0.14)
    return (neck * win).astype(np.float32)


def submental_lift(bgr: np.ndarray, face: Face, amount, t, mc: MaskCache) -> np.ndarray:
    """
    Làm sáng bóng đổ dưới cằm. `amount` là `reshape.double_chin` (bipolar −100..100);
    ≤ 0 ⇒ trả ĐÚNG mảng vào, không copy — xem khối ghi chú ở trên.
    """
    a = bipolar(amount)
    if a <= 0.0:
        return bgr
    zone = submental_zone(mc, t)
    if float(zone.max(initial=0.0)) <= 1e-3:
        # Không có da thân trong mảnh cắt (ảnh cận mặt, cổ bị áo/tóc che kín, segmenter im).
        # Trả ảnh nguyên vẹn chứ KHÔNG đoán một vùng bằng hình học thuần: đoán ở đây là làm
        # sáng một mảng áo hoặc một búi tóc.
        return bgr

    lab = to_lab(bgr)
    L = lab[:, :, 0]
    L_low = blur(L, px(float(face.ipd), _k(t, "submental_radius")))
    ref = _stat(L_low, zone, _k(t, "submental_ref_pct"))
    if not np.isfinite(ref):
        return bgr

    # Cùng công thức với `eye_bags` ngay trên: bù phần THIẾU so với mức tham chiếu, trần mềm
    # theo pixel, rồi nhân biên độ slider × trần cường độ. Trừ trên lớp LOW nhưng cộng vào L*
    # ĐẦY ĐỦ — tương đương sửa lớp low rồi cộng lại lớp high nguyên vẹn, nên lỗ chân lông và
    # vân da vùng cổ giữ nguyên biên độ (xem lập luận đại số ở `reduce_shine`).
    lift = _soft_cap(ref - L_low, _k(t, "submental_cap")) * (a * _k(t, "submental_max"))
    out = lab.copy()
    out[:, :, 0] = L + lift
    return blend(bgr, from_lab(out), zone, 1.0)


# --------------------------------------------------------------------------------------
# Nhiệt màu, sắc, radiance, ửng hồng
# --------------------------------------------------------------------------------------


def tone(bgr: np.ndarray, face: Face, p, t, mc: MaskCache) -> np.ndarray:
    """
    Bốn chỉnh sửa tông da, gộp một lượt Lab vì cả bốn đều chỉ dịch L*/a*/b*.

    Gộp là có chủ ý: mỗi lần `to_lab`/`from_lab` là hai lần chuyển không gian màu trên toàn
    ảnh. Chạy bốn hàm riêng là tám lần chuyển thay vì hai, trong khi bốn phép này giao hoán
    với nhau vì chúng cộng vào ba trục độc lập.

    · temperature → b*  (ấm = ngả vàng).  Nhiệt màu là trục vàng–lam, đúng trục b*.
    · tint        → a*  (dương = ngả hồng-tím). Trục lục–magenta, đúng trục a*.
    · radiance    → L*, CHỈ vùng tối, và tính trên lớp low-frequency. Nâng trên ảnh đầy đủ
                    là nâng cả nhiễu lẫn đáy lỗ chân lông — vùng tối là nơi nhiễu lộ nhất,
                    và kết quả là da sạn lên đúng ở chỗ vừa được "làm rạng rỡ".
    · rosy        → a*, theo GRADIENT của mask gò má BÁM FACE FRAME (`_frame_zone`): mép
                    ngoài của vùng là biên da đo được, không phải vòng oval giải phẫu — nên
                    má hồng phủ tới khung mặt thật thay vì bị cắt cụt giữa má trên mặt
                    nghiêng. Chính vì mask gò má đã tắt dần mềm ở rìa nên má ửng lên mà
                    không có đường viền — má hồng có biên là má tô phấn hỏng, không phải
                    má hồng.

    Cả bốn đều giới hạn trong `mc.skin`: kéo nhiệt màu cả ảnh là việc của `color.py` (chạy ở
    linear, trước toàn bộ pipeline chân dung). Ở đây chỉ đụng vào da.
    """
    temp = bipolar(getattr(p, "temperature", 0.0))
    tint = bipolar(getattr(p, "tint", 0.0))
    rad = norm(getattr(p, "radiance", 0.0))
    rosy = bipolar(getattr(p, "rosy", 0.0))
    if temp == 0 and tint == 0 and rad == 0 and rosy == 0:
        return bgr

    skin = mc.skin
    lab = to_lab(bgr)
    out = lab.copy()

    if temp != 0:
        out[:, :, 2] += temp * _k(t, "tone_temp_gain")
    if tint != 0:
        out[:, :, 1] += tint * _k(t, "tone_tint_gain")

    if rad > 0:
        L_low = blur(lab[:, :, 0], px(face.ipd, _k(t, "radiance_radius")))
        shadow = _smoothstep(L_low, _k(t, "radiance_hi") * 100.0, _k(t, "radiance_lo") * 100.0)
        out[:, :, 0] += rad * _k(t, "radiance_gain") * shadow

    if rosy != 0:
        # `_frame_zone`, KHÔNG phải `_skin_zone`: má hồng phải phủ tới KHUNG MẶT THẬT (face
        # frame), còn `_skin_zone(cheek)` tắt ở vòng oval giải phẫu — vòng đó lọt trong má
        # bên xa camera trên mặt nghiêng, và má hồng dừng ở đó là má hồng cắt cụt.
        out[:, :, 1] += rosy * _k(t, "rosy_gain") * _frame_zone(mc, "cheek_l", "cheek_r")

    return blend(bgr, from_lab(out), skin, 1.0)
