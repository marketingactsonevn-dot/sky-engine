"""
Makeup — trang điểm ảo trên nền landmark + mask sẵn có. Đợt 1: LIPS (son môi).

=================================================================================================
ĐỢT 4 (02/08) — BỐN NHÓM CÓ THANH TRƯỢT MÀ KHÔNG CÓ THUẬT TOÁN
=================================================================================================
`blush` · `brow` · `highlight` · `contour` có params từ 31/07 và có UI từ 10:52 cùng ngày, mà
KHÔNG hàm nào trong file này vẽ chúng — bốn thanh trượt kéo được, lưu được vào preset, và
không đổi một pixel nào. Đợt này viết bốn thuật toán đó, cộng một nhóm thứ năm (`eyeshadow`)
mà UI đã hứa từ trước là "đợt 4".

    má hồng      `_blush`         phép NHÂN có màu trên vùng gò má bám khung mặt thật
    phấn mắt     `_eyeshadow`     phép NHÂN trên dải mí SUY RA từ landmark mắt + mày
    chân mày     `_brow`          tăng TƯƠNG PHẢN sợi-với-da, không đổ mảng tối
    khối có sắc  `_sculpt_color`  dodge/burn dùng CHUNG bảng vùng với tab Portrait, thêm sắc

MỘT DÒNG CHUNG CHO CẢ BỐN — VÌ SAO KHÔNG DÙNG PHÉP ĐÈ. Phép đè (`màu·a + da·(1−a)`) kéo mọi
pixel trong mask về cùng một giá trị khi a lớn, nên chỗ đậm nhất cũng là chỗ PHẲNG nhất: lỗ
chân lông, sợi mày, nếp mí biến mất đúng ở chỗ hiệu ứng mạnh nhất. Đó chính là "vệt sơn". Bốn
nhóm ở đây dùng ba lối khác nhau và không lối nào là phép đè: má/mắt nhân (giữ nguyên mọi tỉ
lệ tương phản), mày tăng tương phản có sẵn, khối dịch L* bằng một trường trơn.

VÙNG: má dùng lại hạ tầng nguyên vẹn (`MaskCache.frame_region` — CÙNG mảng mà Rosy dùng),
khối dùng lại `dodgeburn.sculpt_fields` (cửa chính thức, chung bảng vùng và chung memo với
Sculpt bên Portrait), còn HAI nhóm phải tự dựng: dải mí trên không có trong `REGION_NAMES`
và không thể có (xem `lid_mask`); mày từ 03/08 dựng đa giác riêng nhiều điểm + biên mềm
riêng thay cho đa giác overlay 10 đỉnh (xem `_brow_poly`/`brow_mask`).

=================================================================================================
OPEN-SOURCE PORT — GPUPixel (Apache-2.0, github.com/pixpark/gpupixel) — MEASURED SURVEY
=================================================================================================
Boss asked to use existing open source where it is better. Surveyed: `src/filter/
{lipstick,blusher,face_makeup}_filter.cc` + `res/{mouth,blusher}.png`, face-parsing.PyTorch
`makeup.py` (HSV), PSGAN/BeautyGAN (torch — mask idea only), then MEASURED on three demo photos
(the numbers worth keeping are below; the port is guarded by `engine/tests/test_makeup_port.py`).
Two things measured BETTER and were ported:
    · LIPS: their MULTIPLY makes lightness follow the lipstick colour (the old L*-preserving path
      turned brick red into orange) — ported in the LOW-FREQUENCY band so lip texture survives,
      knob `makeup_lum_follow`. See `_lips`.
    · BLUSH: the powder spot fades in EVERY direction (their oval texture) — adds a horizontal
      Gaussian, knob `makeup_blush_spread_u`. See `blush_field`.
Not ported: their lip mask (hard landmark triangles, teeth NOT removed — teeth Δ 4.46/255 on
demo_train_27, ours 0.0), HSV blending (only 68–77 % high frequency left), whole-block multiply
(gradient correlation 0.50–0.80). Eyeliner/mascara: GPUPixel has none, facer/PSGAN need torch —
ours stays.

=================================================================================================
CLEAN-ROOM — KHÔNG MỘT DÒNG NÀO TỪ vendor/Virtual_Makeup
=================================================================================================
Repo tham khảo không có LICENSE (khảo sát 31/07: GitHub API `license: null`) nên nó chỉ đóng
vai trò DANH MỤC TÍNH NĂNG. Toàn bộ tầng kỹ thuật ở đây là hạ tầng app: vùng môi từ
`keyframe.SKELETON` (FaceLandmarksConnections chính thức, không chép tay), mask qua
`faceregions`/`MaskCache`, blend theo convention `skintone.py`. Công thức addWeighted của repo
đã bị ĐO và LOẠI có căn cứ: cộng +1 vào 74–97% pixel TOÀN ảnh (phá bất biến preset-rỗng),
môi loá thành cam dạ quang thay vì tint.

=================================================================================================
WHY BLEND IN Lab AND KEEP L*
=================================================================================================
Real lipstick is a layer of COLOUR over a surface WITH FORM: lip texture, the shadow in the lip
line and gloss highlights all live in L*. Keeping L* and shifting only a*/b* towards the lipstick
colour is the only way to change colour while texture preserves itself — the same philosophy as all
of `skintone.py`. Matte/velvet/gloss DO touch L*, but in a CONTROLLED way (soft ceiling, narrow band
inside the lips), never replacing the whole channel.

Modulation by the ORIGINAL L* (against the "sticker" look): shadows get a DEEPER colour (higher
target saturation), highlights a LIGHTER one — the colour follows the lip volume instead of lying
flat like a sticker. One cheap multiplication on the low-frequency L* field, negligible cost.

=================================================================================================
LIP MASK — TWO SOURCE TIERS + TWO ANTI-TEETH TIERS
=================================================================================================
    geometry   fill(OUTER lips SKELETON ring) − fill(INNER mouth_inner ring)   always available
    semantic   INTERSECT with EasyPortrait's LIPS class when the model runs     tightens the real edge
    safety     minus mouth_inner + minus the TEETH class AFTER feathering       teeth Δ = 0

Removing teeth AFTER feathering is deliberate: remove first and feather later, and the soft feather
rim falls back onto the teeth — the machine gate "lipstick on teeth = 0" holds only when the
subtraction is the LAST step of the mask chain. The mask lives in `MaskCache` (memo "makeup:*"):
it depends on image + face, NOT on sliders — dragging a slider is only the cheap blend.

=================================================================================================
VIỀN SON MỀM — `edge_soft` (đợt 2, feedback duyệt ảnh của Đại ca 31/07)
=================================================================================================
Bản đợt 1 dừng RẤT sắc ở mép mask: đo vành 8px quanh môi chỉ 0.0–1.4/255, tức gần như cắt
gọn theo mask. Son thật thì mép có một dải mờ lan nhẹ ra ngoài viền. `edge_soft` 0..100 dựng
dải đó:

    trường khoảng-cách  d(x) = khoảng cách từ x tới LÕI mask (m ≥ 0.5), chia cho IPD
    bề rộng             R = edge_soft/100 × núm `makeup_lip_bleed` (IPD)
    đuôi alpha          bleed = 0.5 · (1 − d/R)^gamma      với d < R, ngoài ra = 0
    hợp                 mask = max(lõi, bleed × khoá-răng × protect)

Ba chi tiết là THUẬT TOÁN, không phải khẩu vị:

  · Đỉnh đuôi đúng bằng 0.5 — GIÁ TRỊ CỦA LÕI NGAY TẠI BIÊN hạt giống (định nghĩa của hạt
    giống là m ≥ 0.5). Nhờ vậy `max` nối hai đoạn thành MỘT profile liên tục và đơn điệu,
    và mọi pixel BÊN TRONG lõi giữ nguyên cường độ từng bit — "lan" chỉ thêm phần ngoài,
    không làm đậm phần trong (đòi hỏi trực tiếp của việc).

  · `(1−u)^gamma` với gamma > 1: đạo hàm bằng 0 ở u = 1 nên đuôi TẮT HẲN chứ không cắt
    ngang — dùng smoothstep thì được một mảng phẳng alpha 0.5 sát mép rồi mới dốc, mắt
    đọc ra thành một cái vòng. Và giá đỡ của đuôi bị chặn CỨNG ở R: đó là cơ sở để gate 3
    chứng minh son không lan quá ra da.

  · Khoá-răng nhân vào SAU khi nở — cùng bài học của tầng chống răng ở trên, chỉ nghiêm
    hơn: hạt giống đã trừ răng nên đuôi lan NGƯỢC TRỞ LẠI vào lòng miệng nếu không nhân
    lại. Khoá là 0 TUYỆT ĐỐI trên răng ⇒ 0.5·(…)·0 = 0, Δ răng vẫn = 0 từng bit.

VÌ SAO `edge_soft` KHÔNG PHÁ MaskCache: nó là tham số HÌNH HỌC của mask, nhưng thứ đắt (face
mesh, faceparse, feather, distanceTransform) chỉ phụ thuộc ẢNH — nên chúng nằm trong memo
"makeup:lips*", còn slider chỉ NGƯỠNG LẠI trên trường khoảng-cách đã có, trong đúng cửa sổ
quanh môi (memo "makeup:lips_box"). ĐO 31/07 (900px / 2400px, cùng khuôn mặt):

    dựng MỘT LẦN   mask lõi (gồm faceparse)   933 ms  /  605 ms      ← đã có từ đợt 1
                   trường khoảng-cách        3.17 ms  / 15.4 ms      ← thêm mới
                   cửa sổ làm việc           2.69 ms  / 13.5 ms      ← thêm mới
    MỖI LẦN KÉO    ngưỡng lại trên trường   0.21–0.25 ms / 1.9–2.9 ms
    để so sánh     cả phép blend son         11.4 ms  / 71.3 ms
    và faceparse gọi thêm khi kéo slider: 0 (đếm bằng spy trên `faceparse.parse`)

Tức kéo slider tốn thêm 2–4% của chính phép blend đang chạy. Cách kia — băm nhỏ `edge_soft`
rồi cho vào khoá memo — đo được 3.28 ms / 25.8 ms cho mỗi NẤC MỚI (dilate + feather) và giữ
2.16 MB / 15.4 MB mask cho mỗi nấc trong RAM, mà vẫn nhảy bậc khi kéo. Chọn trường khoảng-cách.

Cường độ 0 ⇒ trả ảnh NGUYÊN VẸN từng bit — bất biến số 1 của engine, gate máy canh.
"""

from __future__ import annotations

import dataclasses

import cv2
import numpy as np

from . import anatomy, dodgeburn, faceregions, mascara
from .core import blur, feather, norm, pbands, px, to_lab
from .landmarks import IRIS_L_RING, IRIS_R_RING, Face
from .masks import FaceFrame, MaskCache, spec_for

# --------------------------------------------------------------------------------------
# Hằng số CHƯA CÓ trong tuning.py — đọc qua `_k()`, cùng cơ chế skintone.PENDING_KNOBS:
# ngày thêm trường vào EngineTuning, module tự dùng giá trị mới mà không sửa một dòng.
# 4 núm ĐÃ CÓ trong tuning (nhóm "Makeup"): makeup_lip_feather, makeup_lip_grow,
# makeup_max, makeup_teeth_thresh — đúng bộ "4 núm tối thiểu" đã chốt; các hằng dưới đây
# chờ SỐ ĐO chỉ ra mới lên Control Center, đúng kỷ luật của repo.
# --------------------------------------------------------------------------------------

PENDING_KNOBS: dict[str, tuple[float, str, str]] = {
    # tên: (mặc định, đơn vị, giải thích)
    "makeup_shade_radius": (0.050, "ipd",
                            "Bán kính trường L* low-frequency dùng điều biến sáng-tối. Cỡ "
                            "mảng bóng trên môi, để vân môi (tần cao) không lọt vào phép "
                            "điều biến — điều biến theo vân là nhấp nháy màu theo texture."),
    "makeup_shade_gain": (0.9, "",
                          "Biên độ điều biến: bão hoà đích nhân (1 + gain·(ref−L)/100). Vùng "
                          "tối hơn tham chiếu 10 L* nhận màu trầm hơn ~9% — đủ bám khối, "
                          "chưa tới mức hai nửa môi lệch tông."),
    "makeup_shade_lo": (0.80, "×",
                        "Sàn của hệ số điều biến — vùng bắt sáng nhạt nhất cũng còn 80% màu."),
    "makeup_shade_hi": (1.18, "×",
                        "Trần của hệ số điều biến — vùng bóng trầm nhất cũng không vượt 118%, "
                        "để bóng khe môi không đổ về đen bệt."),
    "makeup_ombre_gamma_lo": (0.25, "",
                              "Số mũ suy giảm ombre khi spread = 100 — gần phẳng, chỉ còn "
                              "tan nhẹ sát viền (ombre lan hết vẫn là ombre, không thành full)."),
    "makeup_ombre_gamma_hi": (3.0, "",
                              "Số mũ khi spread = 0 — màu dồn hẳn về lõi quanh khe miệng, "
                              "đúng dáng son lòng môi Hàn."),
    "makeup_ombre_core_w": (0.006, "ipd",
                            "Bề dày nét rasterize vòng trong (lõi ombre) khi dựng trường "
                            "khoảng cách. Chỉ cần đủ dày để distanceTransform có mốc; không "
                            "ảnh hưởng biên son."),
    "makeup_matte_strength": (0.45, "",
                              "Tỉ lệ hạ phần L* VƯỢT mức nền môi khi finish = matte, ở "
                              "slider 100. Hạ hết là môi bệt như tượng — cùng bài học "
                              "shine_max của skintone."),
    "makeup_matte_cap": (10.0, "L*",
                         "Trần mềm của phần highlight bị matte hạ — đốm gloss cực gắt chỉ bị "
                         "nén tới đây, không bị san phẳng về nền."),
    "makeup_matte_pct": (55.0, "%",
                         "Phân vị L* low-freq của vùng môi dùng làm 'mức nền môi'. Phần vượt "
                         "LÊN TRÊN mức này mới là highlight để matte nén."),
    "makeup_velvet_scale": (0.5, "×",
                            "Velvet = matte nhân hệ số này (matte nhẹ hơn) — nửa đường giữa "
                            "tint và matte."),
    "makeup_velvet_sat": (0.88, "×",
                          "Velvet ghìm bão hoà đích còn 88% — 'bão hoà trầm' của nhung: màu "
                          "chìm xuống thay vì rực lên."),
    "makeup_gloss_gain": (7.0, "L*",
                          "Mức nâng L* tối đa của shine map khi finish = gloss, gloss = 100, "
                          "amount = 100. Cùng cỡ với radiance_gain của skintone — quá mức này "
                          "là đốm bóng nhựa."),
    "makeup_gloss_span": (12.0, "L*",
                          "Bề rộng dải chuyển của shine map phía trên mức nền môi — đốm bóng "
                          "mọc từ chính vùng đang bắt sáng (kiểu shine map skintone), không "
                          "vẽ specular giả ở chỗ tối."),
    "makeup_bleed_gamma": (1.8, "",
                           "Số mũ của đuôi alpha lan ra ngoài mép môi: (1 − d/R)^gamma. "
                           "gamma > 1 cho đạo hàm 0 ở đầu mút nên đuôi TẮT HẲN, không để "
                           "lại một đường cắt mờ ở đúng bán kính R; gamma càng lớn màu "
                           "càng dồn sát mép. 1.8 là dốc gần tuyến tính ở gốc (nối mượt "
                           "với feather của lõi) mà vẫn tắt êm ở ngọn."),
    "makeup_hole_grow": (0.010, "ipd",
                         "Nở vòng trong (mouth_inner) trước khi trừ khỏi mask son — chừa một "
                         "khe an toàn quanh mép trong, nơi landmark hay trượt nhẹ khi cười."),

    # ── ĐỢT 3 (01/08) — KÍNH ÁP TRÒNG ────────────────────────────────────────────────────
    "makeup_lens_feather": (0.006, "ipd",
                            "Bề mềm biên đĩa mống mắt. Nhỏ hơn hẳn feather môi (0.012) vì mống "
                            "mắt chỉ rộng ~0.24 IPD: cùng một bề mềm mà đặt lên một đĩa nhỏ "
                            "bằng một phần tư sẽ ăn hết vào giữa mống, làm nhạt màu ở đúng chỗ "
                            "đáng đậm nhất."),
    "makeup_lens_dark": (22.0, "L*",
                         "Dưới mức L* này coi là ĐỒNG TỬ / bóng mi, trọng số về 0. Không phải "
                         "khẩu vị: đồng tử gần như đen nên chroma của nó là nhiễu, dịch a*/b* ở "
                         "đó cho ra một con ngươi CÓ MÀU — thứ mắt đọc ra ngay là giả."),
    "makeup_lens_dark_span": (10.0, "L*",
                              "Bề rộng dải chuyển phía trên `makeup_lens_dark`. Có dải mới nối "
                              "mượt từ đồng tử ra vân mống; cắt ngang là một vòng tròn sắc."),
    "makeup_lens_bright": (78.0, "L*",
                           "Trên mức L* này coi là ĐỐM BẮT SÁNG (catchlight) — trọng số về 0. "
                           "Giữ L* không cứu được nó: đốm trắng bị dịch a*/b* thành một đốm CÓ "
                           "MÀU, và catchlight là chi tiết người xem nhìn đầu tiên trong mắt."),
    "makeup_lens_bright_span": (12.0, "L*",
                                "Bề rộng dải chuyển phía dưới `makeup_lens_bright`."),
    "makeup_lens_limbal_w": (0.16, "×r",
                             "Bề dày vành limbal tính theo BÁN KÍNH mống mắt — nên nó tự bất "
                             "biến theo độ phân giải và theo cỡ mắt. 0.16 là dải ngoài cùng "
                             "của mống, đúng chỗ vành limbal thật nằm."),
    "makeup_lens_limbal_gain": (9.0, "L*",
                                "Mức hạ L* tối đa ở mép ngoài vành limbal khi `limbal` = 100. "
                                "Quá mức này là một vòng kẻ đen quanh mống mắt — kiểu lens "
                                "fantasy, không phải lens tự nhiên của spec C.13."),

    # ── ĐỢT 3 (01/08) — KHỬ VÂN/VẢY MÔI (tab Retouch, `blemish.lip_flakes`) ───────────────
    "makeup_flake_scale": (0.014, "ipd",
                           "Bề rộng lớn nhất của một VẢY môi. Top-hat với kernel cỡ này chỉ bắt "
                           "cấu trúc HẸP HƠN nó, nên đốm gloss (rộng gấp nhiều lần) và khối "
                           "sáng-tối của môi đứng ngoài phép trừ. Đo trên bộ demo: vảy khô nằm "
                           "trong 0.006–0.018 IPD."),
    "makeup_flake_cap": (9.0, "L*",
                         "Trần mềm của phần L* bị hạ mỗi pixel. Không có trần thì một vảy cháy "
                         "sáng bị kéo xuống cả chục L* và để lại một chấm TỐI — đổi một khuyết "
                         "điểm sáng lấy một khuyết điểm tối."),
    "makeup_flake_crack": (0.45, "×",
                           "Phần rãnh TỐI (black top-hat) được nâng lên, so với phần vảy sáng "
                           "được hạ xuống. Nhỏ hơn 1 có chủ ý: rãnh môi là vân môi THẬT — xoá "
                           "hết là đôi môi nhựa, đúng thứ gate 4 canh. Vảy khô mới là khuyết "
                           "điểm, nên nó chịu trọn hệ số 1."),
    "makeup_flake_max": (0.85, "×",
                         "Trần cường độ: slider 100 chỉ hạ 85% biên độ vảy đo được. Cùng lệ "
                         "với `shine_max` của skintone — chừa lại một phần là điều kiện để da "
                         "(và môi) còn ra chất da."),

    # ── ĐỢT 3 (01/08) — MÀU TÓC ──────────────────────────────────────────────────────────
    "makeup_hair_floor": (0.030, "α",
                          "Sàn cắt của mask tóc, trừ rồi CHUẨN HOÁ LẠI. Segmenter selfie trả "
                          "một nền alpha ~0.017 (đo 01/08, 8 ảnh: trung bình 0.0166, lớn nhất "
                          "0.0200 ở vùng cách người ≥0.15 IPD) trên KHẮP khung — không trừ đi "
                          "thì nhuộm mạnh sẽ ám màu cả tấm phông. 0.030 cho lề gần gấp đôi ca "
                          "xấu nhất mà sợi tóc thật (alpha 0.2–1.0) gần như không suy suyển."),
    "makeup_hair_feather": (0.008, "ipd",
                            "Bề mềm thêm cho biên mask tóc sau guided filter. Nhỏ, vì guided "
                            "filter đã kéo biên bám cạnh thật (đo 01/08: mức bám cạnh 0.556–"
                            "0.703 lên 0.791–0.971) — feather rộng ở đây là phá lại công đó."),
    "makeup_hair_shade_gain": (0.55, "",
                               "Biên độ điều biến sáng-tối của thuốc nhuộm. Thấp hơn hẳn môi "
                               "(0.90) vì dải L* của mái tóc rộng gấp nhiều lần dải L* của đôi "
                               "môi: cùng một hệ số ở đây sẽ đẩy vùng bóng tóc vượt trần và "
                               "vùng bắt sáng về gần xám."),
    "makeup_hair_shade_lo": (0.70, "×",
                             "Sàn hệ số điều biến — sợi bắt sáng nhất vẫn còn 70% màu nhuộm."),
    "makeup_hair_shade_hi": (1.25, "×",
                             "Trần hệ số điều biến — vùng tóc trầm nhất nhận đậm hơn 25%."),

    # ── ĐỢT 4 (02/08) — HAI HẰNG SỐ CỦA MÁ/MẮT/MÀY CHƯA CẦN LÊN CONTROL CENTER ──────────
    # 17 núm còn lại của đợt 4 ĐÃ nằm trong `EngineTuning` (nhóm "Makeup") và đọc qua
    # `_kn`. Hai cái dưới đây ở lại đây vì chúng là mốc THỐNG KÊ/AN TOÀN, không phải khẩu
    # vị: vặn chúng không cho ra một look khác, chỉ cho ra một phép đo kém tin hơn.
    "makeup_brow_ref_pct": (88.0, "%",
                            "Phân vị L* TRONG mask mày dùng làm mốc 'da giữa sợi'. Phải cao vì "
                            "trong một hàng mày phần lớn pixel LÀ sợi — lấy trung vị là lấy "
                            "chính sợi làm mốc, và khi đó không pixel nào tối hơn mốc để mà "
                            "làm đậm, tức thanh trượt câm ở đúng những khuôn mặt mày rậm nhất."),
    "makeup_lid_floor": (0.030, "ipd",
                         "Bề cao SÀN của dải mí khi chân mày sà quá thấp (mắt sụp mí, hoặc mày "
                         "kẻ dày xuống sát mắt). Không có sàn thì trên đúng những khuôn mặt đó "
                         "mask ra rỗng và thanh phấn mắt câm — mà câm CÓ ĐIỀU KIỆN là loại hỏng "
                         "khó lần ra nhất. Phần leo lên mày vẫn bị cửa cấm chân mày cắt sạch, "
                         "nên nới sàn không bao giờ làm phấn dính mày."),
}


def _k(t, name: str) -> float:
    """Đọc một núm, lấy mặc định ở `PENDING_KNOBS` nếu `EngineTuning` chưa có trường đó."""
    v = getattr(t, name, None)
    return float(PENDING_KNOBS[name][0] if v is None else v)


def _kn(t, name: str, fallback: float) -> float:
    """
    Đọc một núm ĐÃ CÓ trong `EngineTuning` (đợt 4), có đường lùi — cùng lệ `dodgeburn._knob`.

    Khác `_k` ở trên đúng một chỗ và đó là chỗ quan trọng: `_k` tra `PENDING_KNOBS` và NÉM
    KeyError nếu tên không có ở đó, nên nó chỉ đúng cho các hằng CHƯA lên Control Center. 17
    núm của đợt 4 thì đã lên rồi; đưa chúng vào `PENDING_KNOBS` nữa là hai bảng mặc định cho
    cùng một tên, và ngày ai đó sửa Control Center thì bảng kia lặng lẽ nói khác đi.
    """
    v = getattr(t, name, None)
    return fallback if v is None else float(v)


def _smoothstep(x: np.ndarray, e0: float, e1: float) -> np.ndarray:
    """Chuyển tiếp mềm giữa hai ngưỡng — chép đúng ngữ nghĩa bản của skintone (e1 < e0 được)."""
    d = e1 - e0
    if abs(d) < 1e-9:
        return (x >= e0).astype(np.float32)
    s = np.clip((x - e0) / d, 0.0, 1.0)
    return (s * s * (3.0 - 2.0 * s)).astype(np.float32)


def _soft_cap(d: np.ndarray, cap: float) -> np.ndarray:
    """Trần mềm ≈ d khi nhỏ, bão hoà về `cap` khi lớn — đạo hàm liên tục nên không sinh viền."""
    c = max(cap, 1e-6)
    return (c * (1.0 - np.exp(-np.maximum(d, 0.0) / c))).astype(np.float32)


# --------------------------------------------------------------------------------------
# Cổng stage — pipeline hỏi MỘT câu: có việc gì để làm không
# --------------------------------------------------------------------------------------


def _mascara_amounts(p) -> tuple[float, float, float, float]:
    """
    Bốn cường độ mascara 0..1 (trên L/R, dưới L/R), đọc PHÒNG THỦ qua getattr.

    Tách riêng vì cùng một bộ số được hỏi ở BA chỗ (`touched`, `zone`, `_mascara`) — ba bản
    chép tay là ba chỗ để một trường mới lặng lẽ bị quên ở một trong ba.
    """
    m = getattr(p, "mascara", None)
    if m is None:
        return (0.0, 0.0, 0.0, 0.0)
    return (norm(getattr(m, "amount_l", 0.0)), norm(getattr(m, "amount_r", 0.0)),
            norm(getattr(m, "lower_l", 0.0)), norm(getattr(m, "lower_r", 0.0)))


def _lens_amounts(p) -> tuple[float, float]:
    """Hai cường độ lens 0..1 (mắt trái/phải ảnh). Cùng lý do tách riêng như mascara."""
    m = getattr(p, "lens", None)
    if m is None:
        return (0.0, 0.0)
    return (norm(getattr(m, "amount_l", 0.0)), norm(getattr(m, "amount_r", 0.0)))


def _pair_amounts(p, group: str) -> tuple[float, float]:
    """
    Cặp cường độ L/R 0..1 của một nhóm có `amount_l`/`amount_r` (má hồng, phấn mắt).

    Cùng lý do tồn tại như `_mascara_amounts`: mỗi bộ số bị hỏi ở BA chỗ (`_groups_touched`,
    `zone`, hàm render). Ba bản chép tay là ba chỗ để một trường mới bị quên ở đúng một trong
    ba — và triệu chứng của kiểu quên đó là thanh trượt CÂM MỘT NỬA (vẽ được nhưng grain
    không phủ, hoặc ngược lại), thứ khó lần ra hơn hẳn câm hẳn.
    """
    m = getattr(p, group, None)
    if m is None:
        return (0.0, 0.0)
    return (norm(getattr(m, "amount_l", 0.0)), norm(getattr(m, "amount_r", 0.0)))


def _single_amount(p, group: str) -> float:
    """Cường độ 0..1 của một nhóm chỉ có `amount` (mày, bắt sáng, tạo khối, tóc)."""
    m = getattr(p, group, None)
    return 0.0 if m is None else norm(getattr(m, "amount", 0.0))


def _teeth_amounts(p) -> tuple[float, float]:
    """(giảm ố vàng, nâng sáng) 0..1 của nhóm RĂNG — hỏi ở HAI chỗ (`_groups_touched`, `_teeth`)."""
    m = getattr(p, "teeth", None)
    if m is None:
        return (0.0, 0.0)
    return (norm(getattr(m, "whiten", 0.0)), norm(getattr(m, "brighten", 0.0)))


def _eye_amounts(p) -> tuple[float, float, float, float]:
    """
    Bốn cường độ 0..1 của nhóm MẮT (trắng L/R, sáng L/R) — hỏi ở BA chỗ (`_groups_touched`,
    `zone`? không, xem `_eye_enhance`; và chính hàm render). Cùng lý do tách riêng như mascara.
    """
    m = getattr(p, "eye", None)
    if m is None:
        return (0.0, 0.0, 0.0, 0.0)
    return (norm(getattr(m, "white_l", 0.0)), norm(getattr(m, "white_r", 0.0)),
            norm(getattr(m, "bright_l", 0.0)), norm(getattr(m, "bright_r", 0.0)))


def _iris_tools_touched(p) -> bool:
    m = getattr(p, "eye", None)
    return m is not None and any(norm(getattr(m, key, 0.0)) > 0.0 for key in (
        "red_eye_l", "red_eye_r", "iris_detail_l", "iris_detail_r", "catchlight_l", "catchlight_r"))


def _reduction_amounts(p) -> tuple[float, ...]:
    return tuple(norm(getattr(getattr(p, group, None), key, 0.0)) for group, key in (
        ("lips", "reduce_colour"), ("blush", "reduce_l"), ("blush", "reduce_r"),
        ("eyeshadow", "reduce_l"), ("eyeshadow", "reduce_r")))


# --------------------------------------------------------------------------------------
# PER-FACE — quyết định G2 của Đại ca (01/08): mỗi khuôn mặt một bộ makeup riêng
# --------------------------------------------------------------------------------------
#
# HÌNH DẠNG: `MakeupParams` vừa là BỘ MẶC ĐỊNH CHO MỌI MẶT (tám nhóm phẳng, y như trước
# 01/08) vừa mang một danh sách `faces` gồm các bộ ĐẦY ĐỦ ghi đè theo `index`. Mọi hàm của
# module này nhận thêm một tham số `index` TUỲ CHỌN và chỉ dùng nó để CHỌN một trong hai bộ
# đó — không hàm nào phải biết per-face tồn tại.
#
# VÌ SAO `index=None` LÀ MẶC ĐỊNH, VÀ VÌ SAO NÓ TRẢ VỀ BỘ PHẲNG:
#   `None` nghĩa là "người gọi không biết mình đang ở khuôn mặt thứ mấy". Đó chính là tình
#   trạng của mọi lời gọi hiện có (pipeline gọi `apply(bgr, face, p.makeup, t, mc)` trong
#   vòng lặp mặt mà không truyền chỉ số) và của mọi bộ kiểm đợt 1–2. Trả về bộ phẳng ở nhánh
#   đó là giữ hành vi cũ TỪNG BIT, chứ không phải "đoán mặt 0" — đoán mặt 0 sẽ khiến một bộ
#   ghi đè dành cho mặt chính lặng lẽ được áp lên MỌI khuôn mặt trong ảnh.
#
# ĐƯỜNG ĐỌC PRESET CŨ: preset trước 01/08 không có khoá `faces` ⇒ `from_dict` điền `[]` ⇒
# `for_face` luôn trả bộ phẳng ⇒ ảnh ra trùng bit với bản chưa có per-face. Có phép kiểm canh
# đúng chuyện này trên preset đợt 2 thật, xem `tests/test_makeup_perface.py`.


def for_face(p, index: int | None = None):
    """
    Bộ nhóm makeup áp cho khuôn mặt thứ `index` — bộ ghi đè nếu có, ngược lại bộ phẳng.

    Entry ĐẦU TIÊN khớp `index` thắng. Quy tắc này phải được viết ra chứ không để ngầm: danh
    sách trong preset là JSON, tay người sửa được, nên trùng `index` là chuyện có thật — và
    "bản sau đè bản trước" biến thứ tự dòng trong file thành một quyết định thầm lặng.

    Đọc `index` phòng thủ: một entry do tay người gõ có thể để `index` là chuỗi hoặc null, và
    một `TypeError` ném ra từ đây sẽ giết cả lượt render vì một khoá gõ sai trong preset.
    """
    if p is None:
        return None
    if index is None:
        return p
    for fm in getattr(p, "faces", None) or []:
        try:
            if int(getattr(fm, "index", -1)) == int(index):
                return fm
        except (TypeError, ValueError):
            continue        # entry rác — bỏ qua, bộ phẳng vẫn đúng
    return p


def _groups_touched(g) -> bool:
    """
    Một BỘ nhóm có việc gì cho stage TRONG VÒNG LẶP MẶT không.

    KHÔNG tính `hair`: màu tóc chạy trên KHUNG ĐẦY ĐỦ ngoài vòng lặp (xem `apply_hair` — chỉ
    27.9–64.9% khối lượng tóc nằm trong hộp cắt mặt). Gộp nó vào đây là mỗi lần kéo thanh
    nhuộm lại đánh thức nguyên stage per-face để nó chạy qua rồi trả về đúng mảng vào.

    TÁM NHÓM CÒN LẠI ĐỀU CÓ MẶT Ở ĐÂY TỪ 02/08. Bản trước cố ý bỏ `blush`/`brow`/`highlight`/
    `contour` với lý do đúng ở thời điểm đó: bốn nhóm ấy có params, có UI, có preset mà KHÔNG
    hàm nào trong module này vẽ chúng. Đợt 4 viết xong bốn thuật toán (và thêm `eyeshadow`),
    nên bỏ chúng ở đây bây giờ chính là tái tạo lỗi cũ theo chiều ngược lại — thuật toán có,
    cổng chặn, thanh trượt câm không một dòng log.

    THÊM MỘT NHÓM MỚI THÌ PHẢI SỬA BA CHỖ TRONG FILE NÀY: hàm này (cổng stage), `zone` (vùng
    cho grain-match phủ), và `apply` (lượt vẽ thật). Thiếu chỗ thứ nhất là câm hoàn toàn;
    thiếu chỗ thứ hai là vẽ được nhưng thành mảng phẳng lì cạnh vùng da còn hạt; thiếu chỗ
    thứ ba là stage chạy không để làm gì. Cả ba đều im lặng.

    NGOẠI LỆ CÓ CHỦ Ý CỦA CHỖ THỨ HAI: `highlight`/`contour` và `teeth` (18/09) KHÔNG vào `zone`
    — cả ba là phép TÔNG (dịch L*/chroma bằng một trường trơn), không lấy đi một hạt kết cấu nào;
    khai răng vào `zone` là bắt grain rắc lên men răng. Xem docstring `zone`.
    """
    if g is None or not getattr(g, "enabled", True):
        return False
    if max(_reduction_amounts(g)) > 0.0:
        return True
    if _single_amount(g, "lips") > 0.0:
        return True
    if max(_mascara_amounts(g)) > 0.0:
        return True
    if max(_lens_amounts(g)) > 0.0:
        return True
    if max(_pair_amounts(g, "blush")) > 0.0:
        return True
    if max(_pair_amounts(g, "eyeshadow")) > 0.0:
        return True
    if max(_pair_amounts(g, "eyeliner")) > 0.0:
        return True
    if _single_amount(g, "brow") > 0.0:
        return True
    # RĂNG (MK-02, 18/09) — nhóm thứ mười một. Thiếu dòng này là hai thanh răng CÂM hoàn toàn khi
    # chỉ chúng được kéo (đúng bẫy đã ghi ở trên); `test_makeup_teeth` đi qua `pipeline.apply` để
    # canh đúng chỗ này.
    if max(_teeth_amounts(g)) > 0.0:
        return True
    # MẮT (MK-03, 18/09) — nhóm thứ mười hai, cùng cái bẫy «thanh trượt câm» như răng ở trên.
    if max(_eye_amounts(g)) > 0.0 or _iris_tools_touched(g):
        return True
    return max(_single_amount(g, "highlight"), _single_amount(g, "contour")) > 0.0


def touched(p) -> bool:
    """
    True if the makeup stage really has work on AT LEAST ONE face. The pipeline SKIPS the whole
    stage when False (a group toggled off ⇒ the engine skips it while the slider values are kept;
    likewise when every amount is 0).

    Đọc phòng thủ bằng getattr vì preset cũ nạp qua from_dict có thể thiếu nhóm makeup.

    PHẢI QUÉT CẢ `faces`: cổng này gác cho CẢ vòng lặp mặt, nên nó là phép HOẶC trên mọi bộ.
    Chỉ hỏi bộ phẳng thì một ảnh mà Đại ca chỉ tô son cho người đứng bên phải (bộ phẳng để 0,
    ghi đè ở mặt 1) sẽ bị bỏ qua nguyên stage — lại đúng hình dạng "thanh trượt câm không một
    dòng log" đã trả giá 31/07. Cổng RIÊNG của từng mặt nằm ở `apply`/`zone`, nơi có `index`.

    MASCARA và LENS phải có mặt trong điều kiện này: thiếu là cả stage bị bỏ qua khi CHỈ
    chúng được kéo.
    """
    if p is None or not getattr(p, "enabled", True):
        return False
    if _groups_touched(p):
        return True
    return any(_groups_touched(fm) for fm in (getattr(p, "faces", None) or []))


def touched_hair(p, index: int | None = None) -> bool:
    """
    True nếu nhóm MÀU TÓC có việc — cổng RIÊNG, vì nhóm này chạy ngoài vòng lặp mặt.

    Tách khỏi `touched` chứ không nhét chung: hai cổng gác hai stage ở hai vị trí khác nhau
    trong pipeline, và một cổng chung sẽ bắt stage này chạy vì stage kia có việc.
    """
    if p is None or not getattr(p, "enabled", True):
        return False
    g = for_face(p, index)
    if g is None or not getattr(g, "enabled", True):
        return False
    hair = getattr(g, "hair", None)
    return hair is not None and norm(getattr(hair, "amount", 0.0)) > 0.0


# --------------------------------------------------------------------------------------
# Mask môi + trường ombre — thuộc MaskCache, KHÔNG phụ thuộc slider
# --------------------------------------------------------------------------------------


def _fill(shape, poly: np.ndarray) -> np.ndarray:
    m = np.zeros(shape, np.float32)
    cv2.fillPoly(m, [np.round(poly).astype(np.int32)], 1.0)
    return m


def lip_kill(mc: MaskCache) -> np.ndarray:
    """
    Lớp KHOÁ chống răng 0..1 — memo "makeup:lips_kill". 0 = cấm tuyệt đối, 1 = tự do.

    Tách riêng khỏi `lip_mask` vì nó phải được nhân vào HAI LẦN ở hai chỗ khác nhau: cuối
    chuỗi mask lõi, và một lần nữa lên đuôi lan của `edge_soft` (đuôi mọc từ hạt giống ĐÃ
    trừ răng nên nếu không khoá lại nó lan ngược vào đúng chỗ vừa trừ). Nhân hai lần là
    đúng: khoá idempotent ở hai đầu mút (0 và 1), chỗ duy nhất nó bình phương là dải
    smoothstep hẹp quanh ngưỡng răng — mà ở đó "khoá chặt hơn" luôn là phía an toàn.

    Gồm hai tầng:
      · hình học  1 − fill(mouth_inner)           luôn có, cứng
      · ngữ nghĩa 1 − smoothstep(lớp TEETH)       khi model faceparse chạy được
    """
    def make() -> np.ndarray:
        t = mc.t
        h, w = mc.shape
        k = 1.0 - _fill((h, w), faceregions.region_polygon(mc.face, "mouth_inner"))
        par = mc.parse
        if par is not None:
            try:
                thr = float(getattr(t, "makeup_teeth_thresh", 0.25))
                # Không truyền `near` — cùng lý do đã ghi ở lớp LIPS trong `lip_mask`; răng
                # người bên cạnh không nằm trong đa giác môi của mặt này nên trừ "thừa"
                # là vô hại.
                teeth = par.alpha((h, w), _teeth_cls(), guide=mc.bgr, ipd=float(mc.face.ipd))
                k = k * (1.0 - _smoothstep(teeth, thr * 0.5, thr))
            except Exception:
                pass
        return k.astype(np.float32)

    return mc._memo("makeup:lips_kill", make)


def lip_mask(mc: MaskCache) -> np.ndarray:
    """
    CORE lip mask 0..1 — memo "makeup:lips", computed ONCE per image.

    "Core" means WITHOUT the `edge_soft` bleed rim; the rim is built on this mask, see
    `lip_mask_soft` — which is what rendering and `zone()` actually use.

    The order of the chain is part of the algorithm:
      1. fill(OUTER lips ring) − fill(INNER ring grown by `makeup_hole_grow`)  — geometry, always there
      2. grow/shrink the edge by the `makeup_lip_grow` knob                    — compensates bulging landmarks
      3. INTERSECT the faceparse LIPS class when the model exists              — edge hugs the real lips
      4. feather by `makeup_lip_feather` IPD                                   — IPD-based soft edge
      5. × `lip_kill` (mouth_inner + TEETH class ≥ `makeup_teeth_thresh`)      — AFTER feathering, so no
         soft rim lands on the teeth (gate: teeth Δ = 0)
      6. × protect                                                             — engine convention

    Do NOT multiply by the skin mask: lips are not skin — `masks.skin()` deliberately SUBTRACTS the
    lips, so multiplying would make the lip mask erase itself (the trap noted in
    faceregions.region_mask).
    """
    def make() -> np.ndarray:
        t = mc.t
        h, w = mc.shape
        face = mc.face
        ipd = float(face.ipd)

        outer = faceregions.region_polygon(face, "lips")
        inner = faceregions.region_polygon(face, "mouth_inner")

        m = _fill((h, w), outer)

        # Nở/co biên trước khi trừ khe miệng — núm bù cho đường lùi đa giác thuần.
        grow = float(getattr(t, "makeup_lip_grow", 0.0))
        if abs(grow) > 1e-6:
            k = px(ipd, abs(grow), minimum=1) | 1
            el = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
            m = cv2.dilate(m, el) if grow > 0 else cv2.erode(m, el)

        # Khe miệng nở nhẹ — tầng chống răng HÌNH HỌC (tầng 1), trừ mềm trước feather.
        hole = _fill((h, w), inner)
        hk = px(ipd, _k(t, "makeup_hole_grow"), minimum=1) | 1
        hole_grown = cv2.dilate(hole, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (hk, hk)))
        m = m * (1.0 - hole_grown)

        # INTERSECT the semantic LIPS class when the model exists — the model hugs the real lips
        # better than the polygon (IoU 0.811, precision 0.971 — numbers in faceparse.py); without
        # the model the pure polygon still works: the app must survive a minimal bootstrap.
        #
        # Do NOT pass `near` — unlike `masks.skin()`, and this is a MEASURED lesson: `_keep_near`
        # takes the connected component of the union of all non-background classes, but on
        # demo_train_26 @900px the model's LIP blob is SEPARATE from the face blob (6 components,
        # lips a separate 5366 px component on the working grid) — anchoring on the face centre
        # wipes the lips class and the lip mask drops to max 0.0015. Picking the right face is
        # done here by this face's own POLYGON (the multiplication just below): a neighbour's lips
        # cannot fall inside the lip polygon of the face being processed.
        par = mc.parse
        if par is not None:
            try:
                sem = par.alpha((h, w), _lips_cls(), guide=mc.bgr, ipd=ipd)
                m = m * sem
            except Exception:
                pass    # model lỗi giữa chừng — đa giác thuần vẫn đúng vị trí

        m = feather(m, px(ipd, float(getattr(t, "makeup_lip_feather", 0.012))))

        # ── ANTI-TEETH TIER AFTER FEATHERING — the LAST step, nothing may cover it ──────────
        # Subtracting before feathering lets the soft rim fall back onto the teeth; subtracting
        # here gives teeth pixels a mask of EXACTLY 0 ⇒ teeth Δ = 0 bit for bit.
        m = m * lip_kill(mc)

        return np.clip(m * mc.protect, 0.0, 1.0)

    return mc._memo("makeup:lips", make)


def _bleed_max(t) -> float:
    """Bề rộng vành lan (IPD) khi `edge_soft` = 100 — cũng là TRẦN gate 3 canh."""
    return float(getattr(t, "makeup_lip_bleed", 0.060))


def lip_bleed_dist(mc: MaskCache) -> np.ndarray:
    """
    Trường khoảng-cách RA NGOÀI lõi môi, ĐƠN VỊ IPD — memo "makeup:lips_bleed_d".

    = khoảng cách Euclid từ mỗi pixel tới lõi mask (m ≥ 0.5), chia cho IPD. Đây là cả bí
    quyết giữ MaskCache: hình học của vành lan nằm TRỌN trong trường này, nên `edge_soft`
    chỉ còn là một phép ngưỡng số học trên nó — không dilate lại, không feather lại, và
    tuyệt đối không gọi lại segment/faceparse khi kéo slider.

    `DIST_MASK_PRECISE` chứ không phải mask 3×3: mask xấp xỉ sai ~2% khoảng cách, mà bán
    kính vành ở proxy 900px chỉ 6–11 px nên 2% của một con số nhỏ vẫn là bậc thang thấy
    được trên đường đồng mức của đuôi alpha. Bản precise ở khổ này còn RẺ HƠN — riêng lời
    gọi distanceTransform đo 0.65–1.25 ms so với 1.81–2.07 ms của mask 5×5, trên 4 ảnh
    @900px — nên không có gì phải cân nhắc.

    Chia cho IPD ngay tại đây, không để pixel thô: mọi núm của repo là tỉ lệ IPD, và trường
    tính theo IPD thì cùng một `edge_soft` cho cùng một vành thị giác ở proxy 900px lẫn bản
    xuất 44MP (bất biến độ phân giải — gate 5).
    """
    def make() -> np.ndarray:
        seed = (lip_mask(mc) >= 0.5).astype(np.uint8)
        if int(seed.sum()) == 0:
            # Không có lõi thì không có gì để lan — trả trường "xa vô cùng" để mọi ngưỡng
            # đều ra 0, thay vì để distanceTransform trả số vô nghĩa trên ảnh toàn 1.
            return np.full(mc.shape, 1e6, np.float32)
        d = cv2.distanceTransform(1 - seed, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
        return (d / max(float(mc.face.ipd), 1e-6)).astype(np.float32)

    return mc._memo("makeup:lips_bleed_d", make)


def _lip_box(mc: MaskCache) -> tuple[slice, slice]:
    """
    Cửa sổ chữ nhật CHỨA TRỌN vành lan rộng nhất có thể — memo "makeup:lips_box".

    Vành lan sống trong một dải vài pixel quanh môi, còn ảnh là 900×600 (hay 44MP): cửa sổ
    này chiếm 3.3–3.4% số pixel khung. Đo 31/07 — ngưỡng CẢ KHUNG mỗi lần kéo slider tốn
    2.53 ms @900px và 18.0 ms @2400px; ngưỡng trong cửa sổ còn 0.18 ms và 1.53 ms, tức
    rẻ hơn ~12×. Cửa sổ dựng từ LÕI + trần `makeup_lip_bleed` nên nó KHÔNG phụ thuộc
    `edge_soft` — vẫn đúng một mask cho mọi vị trí slider.
    """
    def make():
        m = lip_mask(mc) >= 0.5
        ys, xs = np.nonzero(m)
        h, w = mc.shape
        if ys.size == 0:
            return (slice(0, 0), slice(0, 0))
        pad = int(np.ceil(_bleed_max(mc.t) * float(mc.face.ipd))) + 2
        return (slice(max(0, int(ys.min()) - pad), min(h, int(ys.max()) + pad + 1)),
                slice(max(0, int(xs.min()) - pad), min(w, int(xs.max()) + pad + 1)))

    if "makeup:lips_box" not in mc._cache:
        mc._cache["makeup:lips_box"] = make()     # type: ignore[assignment]
    return mc._cache["makeup:lips_box"]           # type: ignore[return-value]


def lip_mask_soft(mc: MaskCache, edge_soft: float = 0.0) -> np.ndarray:
    """
    Mask son THẬT SỰ dùng để vẽ: lõi + vành lan mềm ra ngoài mép (`edge_soft` 0..100).

    `edge_soft` = 0 ⇒ trả ĐÚNG mảng lõi (không copy) — hành vi đợt 1 giữ nguyên từng bit.

    Đỉnh đuôi = 0.5 vì hạt giống của trường khoảng-cách là {lõi ≥ 0.5}: tại d = 0 hai
    nhánh gặp nhau đúng bằng nhau, `max` nối lại thành một profile liên tục, đơn điệu giảm
    từ trong ra ngoài. Bên trong lõi luôn ≥ 0.5 ≥ đuôi nên `max` KHÔNG đổi một pixel nào
    của phần trong — đúng yêu cầu "lan chỉ nằm ngoài, trong giữ nguyên cường độ".
    """
    core = lip_mask(mc)
    s = norm(edge_soft)
    r = s * _bleed_max(mc.t)
    if s <= 0.0 or r <= 1e-9 or float(core.max()) <= 1e-4:
        return core

    box = _lip_box(mc)
    d = lip_bleed_dist(mc)[box]
    u = np.clip(d / r, 0.0, 1.0)
    # (1−u)^gamma: tắt hẳn ở u = 1 ⇒ giá đỡ bị chặn CỨNG trong r·IPD pixel quanh lõi.
    tail = 0.5 * np.power(1.0 - u, np.float32(_k(mc.t, "makeup_bleed_gamma")))
    # Khoá răng + protect nhân lên ĐUÔI (không nhân lại lên lõi — lõi đã có, nhân lại là
    # bình phương và làm nhạt phần trong, tức phá đúng bất biến "trong giữ nguyên").
    tail *= lip_kill(mc)[box] * mc.protect[box]

    out = core.copy()
    np.maximum(out[box], tail, out=out[box])
    return out


def _lips_cls() -> int:
    from . import faceparse
    return faceparse.LIPS


def _teeth_cls() -> int:
    from . import faceparse
    return faceparse.TEETH


def lip_ombre_field(mc: MaskCache) -> np.ndarray:
    """
    Trường độ-lan 0..1 cho son ombre — memo "makeup:lips_ombre", tính MỘT LẦN cùng mask.

    Giá trị = khoảng cách CHUẨN HOÁ từ lõi môi ra viền:  t = d_lõi / (d_lõi + d_viền).
    Lõi là vòng TRONG (quanh khe miệng — nơi son ombre Hàn đậm nhất), viền là biên ngoài
    của vòng NGOÀI. Chuẩn hoá theo TỔNG hai khoảng cách chứ không theo một bán kính cố
    định, nên t = 0 tại lõi và t = 1 tại viền Ở MỌI ĐỘ DÀY MÔI — môi trên mỏng môi dưới
    dày vẫn tan đều như nhau, và tự bất biến theo độ phân giải (không có hằng pixel nào).

    Ngoài vùng môi trường này vô nghĩa — người dùng nó luôn nhân với `lip_mask` trước.
    """
    def make() -> np.ndarray:
        t = mc.t
        h, w = mc.shape
        face = mc.face
        ipd = float(face.ipd)

        outer = faceregions.region_polygon(face, "lips")
        inner = faceregions.region_polygon(face, "mouth_inner")

        outer_fill = np.zeros((h, w), np.uint8)
        cv2.fillPoly(outer_fill, [np.round(outer).astype(np.int32)], 1)

        # Lõi rasterize thành NÉT (polylines) chứ không fill: miệng khép thì vòng trong
        # suy biến gần thành một đường — fill cho diện tích ~0 nhưng nét thì luôn có mốc
        # cho distanceTransform, cả khi khép lẫn khi cười hở.
        core = np.zeros((h, w), np.uint8)
        cw = px(ipd, _k(t, "makeup_ombre_core_w"), minimum=1)
        cv2.polylines(core, [np.round(inner).astype(np.int32)], True, 1, cw)

        d_in = cv2.distanceTransform((1 - core).astype(np.uint8), cv2.DIST_L2, 3)
        d_out = cv2.distanceTransform(outer_fill, cv2.DIST_L2, 3)
        return np.clip(d_in / (d_in + d_out + 1e-6), 0.0, 1.0).astype(np.float32)

    return mc._memo("makeup:lips_ombre", make)


# --------------------------------------------------------------------------------------
# RĂNG — mặt nạ cho «làm trắng răng tự nhiên» (MK-02, 18/09)
# --------------------------------------------------------------------------------------
#
# NỀN ĐÃ CÓ: lớp TEETH của EasyPortrait (`faceparse.TEETH`) — cùng lớp mà `lip_kill` dùng để CẤM
# son. Ở đây nó được dùng theo chiều ngược lại, nên ngưỡng phải NGHIÊM hơn: cấm son nhầm một dải
# môi chỉ mất một vệt son; làm SÁNG nhầm là cả khoang miệng, lưỡi, lợi phát sáng — đúng thứ audit
# MK-02 cấm («răng không lộ hoặc phân vùng không chắc thì KHÔNG làm sáng cả miệng»).
#
# NĂM CỬA, THEO THỨ TỰ, và cửa nào cũng có lý do đo được hoặc một ca hỏng cụ thể:
#   1. KHÔNG CÓ MODEL ⇒ mặt nạ rỗng. Không có đường lùi hình học: `mouth_inner` là CẢ khoang
#      miệng (răng + lưỡi + bóng tối), làm sáng nó chính là lỗi bị cấm.
#   2. ĐỘ TIN CẬY: smoothstep(conf, `makeup_teeth_conf`, +0.30). Sàn 0.50 > ngưỡng khoá son 0.25
#      ⇒ giá đỡ răng và giá đỡ son RỜI NHAU theo cấu trúc (son = 0 tuyệt đối từ 0.25 trở lên).
#   3. CÁCH LY TỪNG MẶT: × fill(`mouth_inner` của CHÍNH mặt này) nở ~0.03 IPD. Lớp TEETH là của cả
#      mảnh cắt — răng người đứng cạnh, cổ áo trắng bị model nhận nhầm đều nằm ngoài đa giác này.
#   4. CỬA LỘ RĂNG: diện tích mặt nạ ĐÃ QUA cửa 5 < `makeup_teeth_min_area` IPD² ⇒ rỗng. ĐO TRÊN
#      MẢNH CẮT mà pipeline chạy, không trên khung đầy — hai nền đo lệch hơn 2× (xem khối dưới).
#      Ca nhỏ nhất CÓ THẬT: demo_train_25 (yaw +29°) 0.0011–0.0016; miệng khép 0–0.00038.
#   5. HỢP LÝ THEO Lab TỪNG PIXEL: L* quá tối (khoang miệng, bóng khoé) và a* cao (lợi, lưỡi, mép
#      môi) bị loại mềm. EasyPortrait hay dán nhãn TEETH lên lưỡi/đốm bóng son — cửa này bắt buộc.
# Feather RẤT nhỏ (0.004 IPD) rồi NHÂN LẠI các cửa cứng SAU feather — bài học «trừ sau feather»
# của mask son: feather trước rồi thôi là vành mềm rơi trở lại lên lợi.
#
# ------------------------------------------------------------------------------------------------
# MIỆNG HÉ NHỎ — CỬA 4 ĐÃ ĐẶT SAI MỐC, VÀ MỐC SAI ẤY LÀM CẢ CÔNG CỤ CÂM (vá 18/09)
# ------------------------------------------------------------------------------------------------
# Bản đầu để `makeup_teeth_min_area` = 0.004, lấy từ con số 0.0095 IPD² của demo_train_25 trong
# ghi chú test_makeup_gates. Con số ấy đo trên KHUNG ĐẦY ĐỦ. Cửa này thì đo trên MẢNH CẮT mặt —
# thứ mà `pipeline` thật đưa vào — và hai nền đo lệch nhau tới hơn hai lần, vì EasyPortrait chạy
# trên ảnh khác thì trả xác suất khác. Hậu quả đo được 18/09 trên demo_train_25 (yaw +29°, đúng
# ca «small open mouth» mà audit MK-02 đòi chứng minh), qua `pipeline.apply` ở 900–2400 px:
#
#     cửa 2–3 trên KHUNG ĐẦY      0.0055–0.0083 IPD²   ← nền của con số 0.0095 cũ
#     cửa 2–3 trên MẢNH CẮT       0.0024–0.0040 IPD²   ← nền mà cửa 4 THẬT SỰ đo
#     sau cửa 5 (Lab), mảnh cắt   0.0011–0.0016 IPD²   ← thứ bị so với 0.004 ⇒ RỖNG ở MỌI khổ
#       (đo lại 19/09 bằng chia đôi trên chính cổng này: 0.001107 / 0.001533 / 0.001649 ở 900 / 1600 /
#        2400 px — bản đầu ghi trần 0.0018, không tái hiện ở khổ nào)
#
# Tức phân vùng ĐÚNG (đỉnh conf 0.84–0.89, phủ đúng hàng răng trên nhìn thấy được — đã xem ảnh),
# người dùng thấy răng rõ ràng, kéo cả hai thanh lên 100 và KHÔNG một pixel nào đổi. Một công cụ
# câm không báo gì là lỗi tệ hơn một công cụ hơi quá tay, và bản đầu còn ĐÓNG BĂNG lỗi ấy vào máy
# canh (demo_train_25 nằm trong nhóm `KHÉP` với khẳng định «Δ = 0»), nên cái sai tự bảo vệ mình.
#
# CỬA 5 KHÔNG PHẢI THỦ PHẠM — ĐÃ THỬ VÀ ĐÃ BỎ. Đo trên KHUNG ĐẦY thì đúng là cửa Lab bóp
# demo_train_25 xuống còn 0.033 (L* trung vị 24.1), nên thoạt nhìn nó là chỗ phải sửa. Trên MẢNH
# CẮT — nền đo thật — răng ấy nằm ở L* 28.5–33.3 và cửa Lab cho qua 0.26–0.58, hoàn toàn đủ. Một
# bản vá đã dựng thêm «đường cứu» nới cửa sổ Lab theo phân vị của chính vùng model chắc chắn: nó
# làm demo_train_25 sống dậy, NHƯNG ca âm «môi hé» (Test Image00008 — môi hở mà khe TỐI ĐEN, không
# một cái răng nào) cũng sống dậy theo, Δ đỉnh 17.6–19.4/255 giữa khe tối, đúng điều audit cấm.
# Đã bỏ cả đường cứu. Cái tách hai ca ấy là CHÍNH hai hằng số L* tuyệt đối: răng hé 28.5–33.3 vs
# khe tối 15.6–16.5 ⇒ cửa 5 cho qua 0.26–0.58 vs 0.000.
#
# MỐC MỚI 0.0008, đo trên mảnh cắt, sau cửa 5 (`_TEETH_MIN_AREA`):
#     ca DƯƠNG nhỏ nhất   demo_train_25  0.00111 @900 px  (demo_train_15 0.019 · demo_27 0.074)
#     ca ÂM lớn nhất      demo_train_1   0.00038 @1600 px (19 ảnh khép khác + Test Image00008
#                                        ra ĐÚNG 0.00000; ffhq_08786 0.00018)
# 0.0008 nằm giữa, lề KHÔNG đối xứng: 1.38× về phía DƯƠNG (0.001107 / 0.0008) và 2.09× về phía ÂM
# (0.0008 / 0.000383) — bản đầu ghi «1.4× mỗi phía», sai phía âm. Không phải số đẹp, mà là khoảng trống
# đo được giữa hai dải.

_TEETH_MOUTH_GROW = 0.030     # IPD — nở `mouth_inner` trước khi giao (landmark trượt khi cười)
_TEETH_FEATHER = 0.004        # IPD
_TEETH_CONF_SPAN = 0.30       # bề rộng dải chuyển phía trên `makeup_teeth_conf`
# Hai cửa Lab đặt theo SỐ ĐO 18/09 (7 ảnh demo + 37 ảnh FFHQ cười hở
# răng, pixel TEETH ≥ 0.8 trong miệng): răng thật L* trung vị 37–92 (ảnh tối/da sẫm 37–55), a*
# trung vị −4…14 với phân vị 95 tới 16–24 dưới đèn ấm; phần KHÔNG phải răng trong miệng (lợi, lưỡi,
# môi trong) a* trung vị 20–48, khoang miệng L* < 15.
_TEETH_L_LO, _TEETH_L_HI = 20.0, 40.0      # L*: dưới 20 = khoang miệng/bóng sâu, trên 40 = răng
_TEETH_A_LO, _TEETH_A_HI = 15.0, 25.0      # a*: dưới 15 = men răng, trên 25 = lợi/lưỡi/môi
#: Mặc định của `makeup_teeth_min_area` — xem khối «MIỆNG HÉ NHỎ» dưới và help của núm. Ở đây
#: chứ không phải một số rời trong lời gọi `_kn`: hai bản sao của cùng một mặc định là hai bản
#: sẽ lệch nhau.
_TEETH_MIN_AREA = 0.0008
_TEETH_B_FLOOR = 3.0          # b* không bao giờ bị kéo xuống dưới mức này (không ngả xanh/xám)
_TEETH_A_SHARE = 0.35         # phần a* dư được co theo cùng nhịp với b* (ố vàng hơi ngả đỏ)
_TEETH_L_TOP = 99.0           # nâng sáng tiệm cận về đây, không bao giờ vượt (đốm bắt sáng không cháy)


def teeth_mask(mc: MaskCache) -> np.ndarray:
    """
    Mặt nạ RĂNG 0..1 của CHÍNH khuôn mặt này — memo "makeup:teeth", không phụ thuộc slider.

    Rỗng (toàn 0) khi: không có model phân vùng · răng không lộ đủ · mọi pixel bị cửa Lab loại.
    Xem khối ghi chú ngay trên cho năm cửa và lý do của từng cửa.
    """
    def make() -> np.ndarray:
        t = mc.t
        h, w = mc.shape
        zero = np.zeros((h, w), np.float32)
        par = mc.parse
        if par is None:
            return zero
        face = mc.face
        ipd = float(face.ipd)
        try:
            conf = par.alpha((h, w), _teeth_cls(), guide=mc.bgr, ipd=ipd)
        except Exception:
            return zero     # model lỗi giữa chừng — không đoán, không làm sáng

        c_lo = float(np.clip(_kn(t, "makeup_teeth_conf", 0.50), 0.30, 0.95))
        gate = _smoothstep(conf, c_lo, min(c_lo + _TEETH_CONF_SPAN, 0.99))

        mouth = _fill((h, w), faceregions.region_polygon(face, "mouth_inner"))
        k = px(ipd, _TEETH_MOUTH_GROW, minimum=1) | 1
        mouth = cv2.dilate(mouth, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
        gate = gate * mouth
        if float(gate.max()) <= 1e-4:
            return zero

        ys, xs = np.nonzero(gate > 1e-4)
        pad = px(ipd, _TEETH_FEATHER, minimum=1) * 3 + 2
        box = (slice(max(0, int(ys.min()) - pad), min(h, int(ys.max()) + pad + 1)),
               slice(max(0, int(xs.min()) - pad), min(w, int(xs.max()) + pad + 1)))
        lab = to_lab(mc.bgr[box])
        Lb, Ab = lab[:, :, 0], lab[:, :, 1]
        plaus = _smoothstep(Lb, _TEETH_L_LO, _TEETH_L_HI) \
            * (1.0 - _smoothstep(Ab, _TEETH_A_LO, _TEETH_A_HI))
        gb = gate[box]
        hard = gb * plaus
        # CỬA LỘ RĂNG đo trên mặt nạ ĐÃ QUA cửa Lab, KHÔNG trên độ tin cậy thô — và đây là cả lý do
        # cửa 5 phải đứng TRƯỚC cửa 4. Ảnh «môi hé» (Test Image00008: môi hở mà khe TỐI ĐEN, không
        # một cái răng nào) có 0.0028–0.0071 IPD² độ tin cậy trên mảnh cắt, tức CAO HƠN cả ca dương
        # nhỏ nhất; đo thô thì nó lọt cửa và để lại một mảng sáng giữa khe miệng. Sau cửa Lab nó
        # bằng ĐÚNG 0 (L* 15.6–16.5 vs răng hé 28.5–33.3). Đo 18/09 qua `pipeline.apply`.
        ipd2 = max(ipd * ipd, 1e-6)
        area = float((hard > 0.5).sum()) / ipd2
        if area < _kn(t, "makeup_teeth_min_area", _TEETH_MIN_AREA):
            return zero
        m = feather(hard, px(ipd, _TEETH_FEATHER, minimum=1))
        out = zero
        # Nhân lại cửa cứng SAU feather: vành mềm không được rơi lên lợi/môi/khoang miệng.
        out[box] = np.clip(np.minimum(m, 1.0) * (mouth[box] > 0) * plaus * (gate[box] > 1e-4), 0.0, 1.0)
        return out

    return mc._memo("makeup:teeth", make)


# --------------------------------------------------------------------------------------
# IRIS — the base for contact lenses
# --------------------------------------------------------------------------------------
#
# BÁN KÍNH ĐO RIÊNG TỪNG MẮT, KHÔNG DÙNG `face.iris_r_px`: trường đó là TRUNG BÌNH của cả
# tám điểm vành hai bên (xem `landmarks.detect`). Trên mặt nghiêng, mống mắt gần ống kính
# lớn hơn mống xa — đo trên `demo_train_25` (yaw +29°) hai bán kính lệch nhau 8.6%, nên một
# con số chung vừa phủ lố ra lòng trắng ở mắt nhỏ vừa hụt vào trong ở mắt lớn. Bốn điểm vành
# của CHÍNH mắt đó thì không có chuyện ấy.
#
# MASK NÀY KHÔNG NHÂN `mc.protect`, VÀ ĐÓ LÀ NGOẠI LỆ DUY NHẤT CỦA CẢ ENGINE:
# `masks.protect()` đặt 0 lên đúng đĩa mống mắt vì "mọi phép trong engine phải nhân với mask
# này" — mống mắt là vùng cấm. Kính áp tròng là phép DUY NHẤT có việc ở đó; nhân protect vào
# là mask tự xoá mình về 0 tuyệt đối và thanh trượt câm (đúng họ với bẫy "mask son nhân mask
# da" đã ghi ở `lip_mask`). Đổi lại, giới hạn của lens KHÔNG đến từ protect mà đến từ khe mắt:
# phép nhân với đa giác mí là bước CUỐI, sau feather — cùng kỷ luật với tầng chống răng của son.


def iris_geom(face: Face, side: str) -> tuple[np.ndarray, float]:
    """(tâm, bán kính px) của một mống mắt, đo từ CHÍNH bốn điểm vành của mắt đó."""
    c = np.asarray(face.eye_l if side == "l" else face.eye_r, np.float32)
    ring = IRIS_L_RING if side == "l" else IRIS_R_RING
    pts = np.asarray(face.pts, np.float32)
    r = float(np.mean([float(np.linalg.norm(pts[i] - c)) for i in ring]))
    # Mặt quá nhỏ hoặc landmark iris suy biến — lùi về con số trung bình của cả khuôn mặt.
    if not np.isfinite(r) or r <= 0.5:
        r = float(face.iris_r_px)
    return c, r


def iris_mask(mc: MaskCache, side: str) -> np.ndarray:
    """
    Đĩa mống mắt NHÌN THẤY ĐƯỢC 0..1 — memo "makeup:iris:<side>", một lần mỗi ảnh.

    Chuỗi ba bước, và bước cuối là thứ giữ cho màu không leo lên mí:
      1. đĩa tròn (tâm, bán kính) của chính mắt đó                     — hình học, luôn có
      2. GIAO đa giác khe mắt (`face.regions["eye_l"/"eye_r"]`)        — mí che tới đâu
      3. feather `makeup_lens_feather` rồi NHÂN LẠI đa giác khe mắt    — mềm ở trong, cắt
         cứng ở mí

    Bước 3 nhân lại là chủ ý, không thừa: feather nở giá đỡ ra `k` pixel về mọi phía, và ở
    khổ xuất 8192px thì `k` ≈ 10 px — đủ để một vành màu bò lên mép mí. Cắt cứng ở đó cũng
    đúng về vật lý: mí mắt là vật cản ĐỤC, mép của nó vốn là một ranh giới sắc, và chính chỗ
    đó là nơi hàng mi (việc của mascara) nằm đè lên.
    """
    def make() -> np.ndarray:
        h, w = mc.shape
        face = mc.face
        c, r = iris_geom(face, side)
        disc = np.zeros((h, w), np.float32)
        cv2.circle(disc, (int(round(float(c[0]))), int(round(float(c[1])))),
                   max(1, int(round(r))), 1.0, -1, cv2.LINE_AA)
        lid = _fill((h, w), face.regions[f"eye_{side}"])
        m = feather(disc * lid, px(float(face.ipd), _k(mc.t, "makeup_lens_feather")))
        return np.clip(m * lid, 0.0, 1.0)

    return mc._memo(f"makeup:iris:{side}", make)


def iris_ring(mc: MaskCache, side: str) -> np.ndarray:
    """
    Trọng số VÀNH LIMBAL 0..1 — memo "makeup:iris_ring:<side>". 0 ở lõi mống, 1 ở mép ngoài.

    Bề dày tính theo BÁN KÍNH MỐNG (`makeup_lens_limbal_w`), không theo IPD và tuyệt đối
    không theo pixel: vành limbal là một đặc điểm CỦA MỐNG MẮT, nên nó phải co giãn cùng
    mống — mắt to mắt nhỏ, ảnh proxy hay bản xuất 44MP đều ra cùng một tỉ lệ thị giác.

    Dựng trong CỬA SỔ quanh mắt chứ không trên cả khung: đĩa mống rộng ~0.24 IPD, tức vài
    phần nghìn diện tích ảnh — một `mgrid` cả khung ở khổ xuất là hàng trăm MB cho một vòng
    tròn bé bằng đầu ngón tay.
    """
    def make() -> np.ndarray:
        h, w = mc.shape
        c, r = iris_geom(mc.face, side)
        out = np.zeros((h, w), np.float32)
        pad = int(np.ceil(r)) + 2
        y0, y1 = max(0, int(c[1]) - pad), min(h, int(c[1]) + pad + 1)
        x0, x1 = max(0, int(c[0]) - pad), min(w, int(c[0]) + pad + 1)
        if y1 <= y0 or x1 <= x0:
            return out
        yy, xx = np.mgrid[y0:y1, x0:x1]
        d = (np.hypot(xx - float(c[0]), yy - float(c[1])) / max(r, 1e-6)).astype(np.float32)
        out[y0:y1, x0:x1] = _smoothstep(d, 1.0 - _k(mc.t, "makeup_lens_limbal_w"), 1.0)
        return out * iris_mask(mc, side)

    return mc._memo(f"makeup:iris_ring:{side}", make)


#: Co khe mắt vào trong bao nhiêu (×IPD) trước khi lấy lòng trắng. Bờ mi, hàng mi và cục lệ
#: (caruncle) đều nằm ĐÚNG trên biên đa giác mắt, nên không co là mask ăn cả ba. 0.008 đo bằng
#: mắt trên crop phóng 4× của tám ảnh chứng: 0.004 còn để lại một viền mi ở khoé trong, 0.012
#: bắt đầu ăn hết dải trắng mỏng của mắt nheo (ffhq_16694 chỉ còn ~0.002 IPD²).
_SCLERA_ERODE = 0.008
#: Nở đĩa mống trước khi TRỪ — cùng hệ số 1.15 mà `masks.protect` dùng cho đúng việc ấy. Vành
#: limbal và bóng mi trên mống không có biên sắc, nên đĩa đúng bằng bán kính landmark vẫn để lọt
#: một vòng mống sát mép.
_SCLERA_IRIS_GROW = 1.15
#: Trần a* của lòng trắng. Cục lệ hồng ở khoé trong và mạch máu đỏ có a* cao hơn hẳn; lòng trắng
#: thật đo trên tám ảnh chứng có a* gần trung tính. Bậc mềm ±4 quanh trần.
_SCLERA_A_MAX = 12.0
#: Cửa sổ L* quanh phân vị 80 CỦA CHÍNH ỨNG VIÊN — xem docstring `sclera_mask` về vì sao phải
#: tương đối chứ không phải một ngưỡng cố định.
_SCLERA_L_LO, _SCLERA_L_HI = -18.0, -6.0
#: Hai phép hình thái dựng MỐC DA MẶT của `_face_L` (×IPD): co vòng oval vào `_FACE_L_ERODE` để
#: rời tóc/nền ở mép, và nở các vùng mắt/mày/môi/mũi ra `_FACE_L_GROW` trước khi trừ. Không có
#: bước nào đọc `mc.skin` — xem `_face_L` về vì sao (đo 384–571 ms/mặt, có cả một lượt segmenter).
_FACE_L_ERODE, _FACE_L_GROW = 0.10, 0.05
#: IPD (px) của bản thu nhỏ mà `_face_L` đo trên đó. 120 px là cỡ khuôn mặt ở khung duyệt nhỏ
#: nhất mà app còn dò mặt — dưới nữa thì vùng da còn quá ít pixel cho một trung vị vững.
_FACE_L_IPD = 120.0


def _face_L(mc: MaskCache) -> float:
    """
    L* TRUNG VỊ của da khuôn mặt này — memo "makeup:faceL". Mốc TUYỆT ĐỐI cho `sclera_mask`.

    Chỉ dựng bằng LANDMARK: vòng oval co vào `_FACE_L_ERODE` (rời tóc mái và nền ở mép) trừ đi
    mắt·mày·môi·mũi đã nở `_FACE_L_GROW`. Vài phép đa giác + một trung vị, không model nào.

    VÌ SAO KHÔNG DÙNG `mc.skin` — thứ vốn là vật mang sự thật «da ở đâu». Đo 18/09: `mc.skin`
    lần đầu 383.9 ms @1200 px và 571.3 ms @3000 px, VÀ nó gọi selfie-segmenter (đếm được 1 lượt).
    Trong preset chỉ kéo bốn thanh mắt thì không ai khác hỏi tới nó, nên dùng nó ở đây là bắt
    «làm sáng lòng trắng» một mình trả tiền cho cả mask da + một model. Mốc này chỉ cần một con
    số DUY NHẤT (độ sáng chung của mặt), mà số ấy thì mặt nạ thô cũng cho đúng: đo trên 15 ảnh
    chứng (demo 1/7/14/19/25/33 + 9 ảnh FFHQ nheo/tóc mái/da sẫm/đèn ấm), tỉ lệ Lref/L_mặt lệch
    ≤ 0.02 giữa mốc rẻ này và `mc.skin` ở 13/15 khuôn mặt — hai mốc xếp hạng các ca GIỐNG HỆT
    nhau, kể cả ca phải loại (ffhq_16694: 0.239/0.284 theo mốc rẻ, 0.237/0.281 theo `mc.skin`).
    """
    def make() -> np.ndarray:
        face = mc.face
        ipd = float(face.ipd)
        # TRÊN BẢN THU NHỎ, và đây không phải tối ưu vặt: ở khổ xuất mảnh cắt là 4672×4160, mà
        # `to_lab` cả mảnh ấy là 233 MB cho MỘT con số — đo 18/09: 845 ms/mặt, tức gần bằng cả
        # `_lips` ở cùng khổ. Trung vị độ sáng của một vùng rộng bằng cả khuôn mặt thì bất biến
        # theo khổ (INTER_AREA là trung bình cục bộ), nên thu về IPD ~`_FACE_L_IPD` px là mất
        # 0.00 đơn vị L* mà còn ~3 ms. Nó cũng làm mốc này KHỚP giữa khung duyệt và khung xuất
        # theo cấu trúc — cùng lý do `sclera_mask` phải qua gate preview/export.
        h, w = mc.shape
        sc = min(1.0, _FACE_L_IPD / max(ipd, 1e-3))
        if sc < 1.0:
            hw = (max(8, int(round(h * sc))), max(8, int(round(w * sc))))
            nho = cv2.resize(mc.bgr, (hw[1], hw[0]), interpolation=cv2.INTER_AREA)
        else:
            hw, nho = (h, w), mc.bgr
        ipd_s = ipd * (hw[1] / max(w, 1))

        def veo(p) -> np.ndarray:
            return np.asarray(p, np.float64) * np.asarray(
                [hw[1] / max(w, 1), hw[0] / max(h, 1)], np.float64)

        k = px(ipd_s, _FACE_L_ERODE, minimum=1) | 1
        trong = cv2.erode(_fill(hw, veo(face.oval)),
                          cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
        lo = np.zeros(hw, np.float32)
        for r in ("eye_l", "eye_r", "brow_l", "brow_r", "lips", "nose"):
            p = face.regions.get(r)
            if p is not None:
                lo = np.maximum(lo, _fill(hw, veo(p)))
        k2 = px(ipd_s, _FACE_L_GROW, minimum=1) | 1
        lo = cv2.dilate(lo, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k2, k2)))
        sel = (trong > 0.5) & (lo <= 0.5)
        if int(sel.sum()) < 32:
            return np.float32(-1.0)              # mặt quá nhỏ/quá nghiêng ⇒ «không biết»
        return np.float32(np.median(to_lab(nho)[:, :, 0][sel]))

    return float(mc._memo("makeup:faceL", make))


def sclera_mask(mc: MaskCache, side: str) -> np.ndarray:
    """
    LÒNG TRẮNG của mắt `side` 0..1 — memo "makeup:sclera:<side>". Mắt nhắm ⇒ mảng RỖNG.

    =========================================================================================
    VÌ SAO KHÔNG DÙNG LỚP «MẮT» CỦA faceparse — ĐO RỒI VÀ LOẠI
    =========================================================================================
    Kế hoạch ban đầu (bản đồ scout MK-03) là «lớp eye của faceparse TRỪ đĩa mống». Đo 18/09 ở
    1600 px trên mười ảnh chứng, alpha lớp `EYE_L/EYE_R` của EasyPortrait:

        trên vùng ỨNG VIÊN lòng trắng   trung vị 0.0 · 0.0 · 0.1 · 0.2 · 0.3 · 0.4 · 0.6 ·
                                        0.6 · 0.7 · 0.8 · 0.8 · 1.0   (mười ảnh, hai mắt)
        trên ĐĨA MỐNG                   trung vị 0.6 – 1.0 ở 19/20 mắt

    Tức lớp ấy KHÔNG phải «khe mắt», nó gần như là MỐNG MẮT: nó bật mạnh nhất đúng ở chỗ ta
    phải trừ đi, và trên hai ảnh (ffhq_04100, ffhq_16694) nó bằng 0.0 ngay trên lòng trắng.
    Nhân nó vào là mặt nạ RỖNG trên hai khuôn mặt và TRÀN VÀO MỐNG trên số còn lại. Không dùng.

    =========================================================================================
    BA TẦNG THẬT, và tầng thứ ba là tầng duy nhất phụ thuộc ẢNH
    =========================================================================================
      1. khe mắt = đa giác `regions["eye_*"]` CO VÀO `_SCLERA_ERODE` — rời bờ mi và hàng mi;
      2. TRỪ đĩa mống (`iris_geom`) đã nở `_SCLERA_IRIS_GROW` — 0 tuyệt đối trong mống;
      3. hai cửa theo MÀU, vì hai tầng trên vẫn còn bóng mi, khoé mắt và cục lệ:
         · a* ≤ `_SCLERA_A_MAX` (bậc mềm)  — bỏ cục lệ hồng và mạch máu đỏ;
         · L* ≥ (phân vị 80 của ứng viên) + `_SCLERA_L_LO` (bậc mềm tới `_SCLERA_L_HI`).

    VÌ SAO NGƯỠNG L* PHẢI TƯƠNG ĐỐI. Đo trên chính mười ảnh ấy, L* trung vị của vùng ứng viên
    chạy từ 9.0 (ffhq_16694, mắt sâu trong bóng) tới 55.4 (demo_train_1) — và L* trung vị của
    MỐNG chạy từ 2.0 tới 30.7. Hai dải CHỒNG NHAU: một ngưỡng cố định đủ cao để loại mống của
    ảnh sáng sẽ xoá sạch lòng trắng của ảnh tối. Phân vị 80 của chính ứng viên là «chỗ sáng
    nhất trong khe mắt này», và lòng trắng luôn là thứ sáng nhất ở đó — bất biến qua phơi sáng.

    =========================================================================================
    HAI CỬA, KHÔNG PHẢI MỘT — VÀ CỬA THỨ HAI LÀ CỬA TUYỆT ĐỐI (vá 18/09)
    =========================================================================================
    Cái giá của một ngưỡng THUẦN tương đối: phân vị 80 của ứng viên KHÔNG BAO GIỜ rỗng. Mắt
    NHEO vẫn có một «chỗ sáng nhất trong khe», chỉ có điều chỗ ấy là khe mí tối chứ không phải
    lòng trắng — và bản đầu của phép này nhận nó. Đo 18/09 ở 1200 px, ffhq_16694 (nheo thật,
    corpus gắn thẻ), thanh «Làm sáng lòng trắng» 100:

        mắt trái  480 pixel · 0.00565 IPD² · L* trong mask trung vị 9.0, phân vị 99 chỉ 26.0
        mắt phải  427 pixel · 0.00263 IPD² · L* trung vị 10.2 · Δ ĐỈNH 14.75/255, ΔL* +3.2

    tức một mảng SÁNG LÊN nằm trong khe mắt nheo — đúng ca mà thiết kế tự nhận là nó chặn. Cửa
    diện tích không bắt được: 0.00565 IPD² CAO HƠN cả lòng trắng thật của demo_train_1 (0.00434).

    Cửa thứ hai vì thế phải hỏi một câu khác hẳn: «chỗ sáng nhất trong khe này có sáng bằng một
    mặt phản xạ TRẮNG dưới ánh sáng của chính khuôn mặt này không» — `Lref ≥ san · _face_L(mc)`,
    `san` = `makeup_eye_sclera_floor`. Tỉ lệ chứ không phải hiệu, vì nó phải sống được cả ở ảnh
    thiếu sáng lẫn ảnh dư sáng. Đo trên 15 khuôn mặt (Lref / L* trung vị da mặt):

        lòng trắng THẬT   0.615 – 1.893   (thấp nhất: ffhq_19916 mắt phải trong bóng 0.615;
                                           demo_train_14 mắt hé 0.685; ffhq_14937 0.772)
        khe mắt NHEO      0.237 – 0.284   (ffhq_16694 hai mắt) · 0.526 – 0.587 (ffhq_04686,
                                           vốn đã bị cửa diện tích loại)

    Mặc định 0.45 nằm giữa hai dải: cách lòng trắng thật thấp nhất 1.37× (0.615 / 0.45) và cách
    khe nheo cao nhất 1.58× (0.45 / 0.284) — không phải một số
    đẹp, mà là khoảng trống đo được. VÀ KHÔNG THAY cửa tương đối: một ngưỡng L* tuyệt đối vẫn
    không tách được lòng trắng khỏi mống (hai dải chồng nhau, số ở trên), nên cửa 1 lọc «chỗ nào
    trong khe», cửa 2 trả lời «khe này có lòng trắng không». Bỏ một trong hai là hỏng một ca.

    FEATHER RỒI ĐÓNG LẠI HAI CỬA CỨNG (bài học `_kill_zone`/`lid_mask`): làm mềm trước rồi
    nhân lại khe-đã-co và (1 − mống) để vành mềm không rơi TRỞ LẠI vào mống hay lên bờ mi.

    MẮT NHẮM / BỊ CHE: bước 1 và 2 lo mắt NHẮM HẲN (demo_train_14 mắt trái: 171 pixel ứng viên
    ⇒ mask 0.0 IPD²); mắt NHEO và mắt bị tóc/vật che — chỗ khe vẫn mở nhưng cái nhìn thấy là
    bóng chứ không phải lòng trắng — là việc của cửa tuyệt đối trên. Người gọi còn một cửa diện
    tích `makeup_eye_min_area` nữa ở `_eye_enhance`, nhưng ba cửa ấy bắt ba thứ KHÁC NHAU.
    """
    def make() -> np.ndarray:
        face = mc.face
        ipd = float(face.ipd)
        out = np.zeros(mc.shape, np.float32)
        poly = np.asarray(face.regions[f"eye_{side}"], np.float64)
        # TRONG HỘP BAO của khe mắt, không trên cả khung: khe mắt rộng ~0.05 IPD², tức vài phần
        # NGHÌN diện tích ảnh, mà `to_lab` cả khung ở khổ xuất 60 MP là ~700 MB cho một vòng tròn
        # bé bằng hạt đậu. Lề = bán kính feather + bán kính co, để hai phép hình thái không đọc
        # trượt ra ngoài hộp. Cùng lối `_teeth`/`_gamut_limit` đã đi.
        le = px(ipd, _SCLERA_ERODE) + px(ipd, 0.004) + 2
        h, w_img = mc.shape
        y0 = max(0, int(np.floor(poly[:, 1].min())) - le)
        y1 = min(h, int(np.ceil(poly[:, 1].max())) + le + 1)
        x0 = max(0, int(np.floor(poly[:, 0].min())) - le)
        x1 = min(w_img, int(np.ceil(poly[:, 0].max())) + le + 1)
        if y1 <= y0 or x1 <= x0:
            return out
        box = (slice(y0, y1), slice(x0, x1))
        hw = (y1 - y0, x1 - x0)

        khe = _fill(hw, poly - np.asarray([x0, y0], np.float64))
        r_er = px(ipd, _SCLERA_ERODE)
        khe_co = cv2.erode(khe, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r_er, r_er)))
        c, r = iris_geom(face, side)
        mong = np.zeros(hw, np.float32)
        cv2.circle(mong, (int(round(float(c[0]) - x0)), int(round(float(c[1]) - y0))),
                   max(1, int(round(r * _SCLERA_IRIS_GROW))), 1.0, -1, cv2.LINE_AA)
        ung = (khe_co > 0.5) & (mong < 0.5)
        if int(ung.sum()) < 8:
            return out

        lab = to_lab(mc.bgr[box])
        L, A = lab[:, :, 0], lab[:, :, 1]
        Lref = float(np.percentile(L[ung], 80.0))
        # CỬA TUYỆT ĐỐI — xem khối «HAI CỬA, KHÔNG PHẢI MỘT» trong docstring. Phân vị 80 chỉ nói
        # «chỗ sáng nhất TRONG khe này», nó không bao giờ rỗng; câu hỏi còn lại là «chỗ ấy có
        # sáng như một mặt phản xạ trắng dưới ánh sáng của CHÍNH khuôn mặt này không».
        san = float(_kn(mc.t, "makeup_eye_sclera_floor", 0.45))
        if san > 0.0:
            L_mat = _face_L(mc)
            if L_mat > 0.0 and Lref < san * L_mat:
                return out
        m = khe_co * (1.0 - mong)
        m = m * _smoothstep(L, Lref + _SCLERA_L_LO, Lref + _SCLERA_L_HI)
        m = m * (1.0 - _smoothstep(A, _SCLERA_A_MAX - 4.0, _SCLERA_A_MAX + 4.0))
        m = feather(m.astype(np.float32), px(ipd, 0.004))
        out[box] = np.clip(m * (khe_co > 0.5) * (mong < 0.5), 0.0, 1.0)
        return out

    return mc._memo(f"makeup:sclera:{side}", make)


def eye_open_mask(mc: MaskCache, side: str) -> np.ndarray:
    """
    KHE MẮT NHÌN THẤY ĐƯỢC = lòng trắng ∪ mống — memo "makeup:eyeopen:<side>".

    Giá đỡ của «Độ sáng mắt»: nâng sáng phải ăn cả mống, nếu không mống thành một đĩa tối nằm
    giữa một vùng trắng vừa được nâng — đúng thứ ai cũng nhận ra là ảnh đã sửa. Hợp của HAI mảng
    ĐÃ CÓ chứ không dựng mảng thứ ba: `iris_mask` là đúng đĩa mà `_lens` đã dùng từ 05/09, nên
    «mống nằm ở đâu» vẫn chỉ có một vật mang sự thật ấy. Hàng mi và bờ mi nằm ngoài cả hai.
    """
    return mc._memo(f"makeup:eyeopen:{side}",
                    lambda: np.maximum(sclera_mask(mc, side),
                                       iris_mask(mc, side)).astype(np.float32))


# ================================================================================================
# ĐỢT 4 (02/08) — VÙNG CHO MÁ · MẮT · MÀY
# ================================================================================================
#
# BA VÙNG, BA NGUỒN KHÁC NHAU, VÀ SỰ KHÁC NHAU ĐÓ LÀ CHỦ Ý:
#
#   má hồng   `MaskCache.frame_region("cheek_*")`   vùng ĐÃ CÓ, dùng chung y hệt với Rosy
#   chân mày  dựng tại chỗ từ hai hàng mày anatomy  xem `_brow_poly` (lệnh 03/08)
#   dải mí    dựng tại chỗ từ landmark mắt + mày    KHÔNG có sẵn ở đâu — xem `lid_mask`
#
# Vùng đầu là "đừng dựng bộ thứ hai": mọi thứ nó cần đã nằm trong hạ tầng, và một bản
# sao thứ hai của cùng một vùng là một bản sẽ trôi khỏi bản gốc sau vài lần sửa. Hai vùng
# sau là ngoại lệ có căn cứ. Mí: `REGION_NAMES` không có "mí trên" và KHÔNG THỂ có — mí là
# một dải bám theo bờ mi, mà bờ mi thì hẹp lại/mở ra theo độ nhắm mắt của từng tấm ảnh, nên
# nó phải suy từ landmark của chính khuôn mặt đó chứ không phải từ một ellipse trong bảng.
# Mày (đợt đầu dùng `faceregions.region_mask("brow_*")`, đổi theo lệnh 03/08): đa giác
# chung 10 đỉnh + feather chung 0.012 IPD là hình dạng cho OVERLAY, còn để NHUỘM thì nó gãy
# khúc và biên cắt sắc như dao — mask nhuộm cần trần nới cho sợi dựng đứng, biên cong theo
# dáng mày và độ tan riêng, ba thứ không được phép đổ ngược vào feather CHUNG của mọi vùng
# POLY. `zone()` vẫn gộp đúng `brow_mask` nên gate «Δ ngoài hợp-vùng = 0» tự khớp.
#
# CẢ BA ĐỀU THUỘC `MaskCache`: phụ thuộc ẢNH + KHUÔN MẶT + núm engine, KHÔNG phụ thuộc thanh
# trượt của người dùng. Đó là điều kiện để kéo thanh vẫn realtime, và cũng là ràng buộc mà
# đợt này được giao thẳng ("Mask KHÔNG được phụ thuộc thanh trượt"). Núm engine nằm trong
# khoá memo vì đổi núm ở Control Center thì phải ra một vùng khác thật.


def blush_field(mc: MaskCache, side: str, rise: float, spread: float,
                spread_u: float = 0.0) -> np.ndarray:
    """
    Vùng phấn má bên `side` — memo "makeup:blush:*". Vùng má THẬT, nâng lên đỉnh gò má.

    PORT 05/09 — FALLOFF NGANG KIỂU GPUPixel (`blusher.png` + `face_makeup_filter.cc`):
    phấn má của họ là MỘT ĐỐM MỀM hình bầu dục dán lên tam giác má (texture tan về trắng ở
    mọi phía, trắng × ảnh = ảnh). Bản 02/08 chỉ có cửa sổ Gauss DỌC, còn chiều ngang lấy
    nguyên biên vùng `cheek_*` — nên ở 100 phấn chạy tới tận cánh mũi và mép ngoài là mép
    của vùng (softness 0.35), không phải mép của một đốm phấn. `spread_u` > 0 nhân thêm
    Gauss theo trục u quanh tâm vùng, cùng cách với cửa sổ dọc. Đo 05/09 @900px, 3 ảnh,
    má 100: độ dốc mép (max|∇Δ| / maxΔ) 0.89–1.28 → 0.55–1.15 (u = 0.70), tương quan
    Laplacian trong má 0.9929–0.9951 → 0.9943–0.9959, phủ 94–96 % vùng má, Δ lòng mắt 0.
    `spread_u` = 0 giữ nguyên hành vi 02/08 từng bit (không nhân gì).

    NỀN LÀ `frame_region`, KHÔNG PHẢI `skin_region`, và đó là một lỗi đã trả giá xong ở
    đường Rosy: ellipse `cheek_*` lấy mép ngoài từ vòng oval GIẢI PHẪU của face mesh, mà ở
    mặt nghiêng vòng đó nằm lọt TRONG má bên xa camera — nên hiệu ứng bị cắt cụt giữa má.
    `frame_region` swaps exactly one input: the outer edge is read from the MEASURED FACE
    FRAME. It reuses Rosy's own version (same `softness` 0.35), so both paths share ONE memo
    array and turning both on costs no extra mask — the "shared mask" promise of blush.

    PHẦN THÊM CỦA PHẤN MÁ LÀ MỘT CỬA SỔ DỌC. Vùng `cheek_*` chạy từ bờ mi dưới xuống tận
    mép trên của môi — đó là cả cái má, và phấn má phủ kín cả cái má là kiểu trang điểm sân
    khấu những năm 80. Phấn thật nằm trên ĐỈNH GÒ MÁ, tức nửa trên của vùng đó, và tan dần
    ra mọi phía. Nên nhân thêm một cửa sổ Gauss theo trục v của KHÔNG GIAN MẶT CHUẨN, tâm
    nâng lên `rise` lần nửa chiều cao vùng.

    VÌ SAO GAUSS CHỨ KHÔNG PHẢI MỘT ELLIPSE THỨ HAI: ellipse có biên (dù mềm), và biên của
    nó cắt ngang biên của vùng má — hai đường cong gặp nhau tạo một góc, và một góc trong
    một mảng phấn là thứ mắt bắt được ngay. Gauss không có giá đỡ hữu hạn nên không có biên
    nào để cắt: hình cuối cùng chỉ có đúng một đường bao, của chính vùng má.

    Cửa sổ tính trên `mc.grid` — lưới mặt-chuẩn đã cache cho cả 21 vùng — nên nó là vài
    phép số học trên mảng có sẵn, không phải một phép biến đổi toạ độ mới.
    """
    key = f"makeup:blush:{side}:{rise:.4f}:{spread:.4f}:{spread_u:.4f}"

    def make() -> np.ndarray:
        base = mc.frame_region(f"cheek_{side}", 0.35)
        gu, gv = mc.grid
        cu, cv_, ru, rv, _ang = spec_for(mc.face, f"cheek_{side}")
        # Tâm cửa sổ nâng LÊN (v giảm = đi lên trong không gian mặt chuẩn).
        v0 = cv_ - rise * rv
        tv = (gv - np.float32(v0)) / np.float32(max(rv * spread, 1e-6))
        f = base * np.exp(-0.5 * tv * tv)
        if spread_u > 1e-6:
            # Gauss NGANG quanh tâm vùng — đốm phấn tan về mọi phía (port GPUPixel, xem trên).
            tu = (gu - np.float32(cu)) / np.float32(max(ru * spread_u, 1e-6))
            f = f * np.exp(-0.5 * tu * tu)
        return f.astype(np.float32)

    return mc._memo(key, make)


def _upper_lid_uv(face: Face, side: str) -> np.ndarray:
    """
    Đường BỜ MI TRÊN của mắt `side`, trong không gian mặt chuẩn, sắp theo u tăng dần.

    Vòng mắt của MediaPipe là một chu trình kín 16 đỉnh, KHÔNG có nhãn "trên"/"dưới". Cách
    tách đúng là hình học chứ không phải chỉ số: hai KHOÉ mắt là hai đỉnh cực trị theo u,
    chúng chia chu trình thành hai cung, và cung nào có v trung bình NHỎ HƠN là cung trên
    (v dương hướng xuống). Cách này đúng ở mọi độ nghiêng đầu và mọi độ nhắm mắt vì nó chỉ
    dùng thứ tự vòng — thứ mà face mesh bảo đảm — chứ không dùng một bảng chỉ số chép tay.
    """
    uv = face.to_canonical(np.asarray(face.regions[f"eye_{side}"], np.float64))
    n = len(uv)
    i0, i1 = int(np.argmin(uv[:, 0])), int(np.argmax(uv[:, 0]))

    def arc(a: int, b: int) -> np.ndarray:
        out = [a]
        while out[-1] != b:
            out.append((out[-1] + 1) % n)
        return np.asarray(out, np.int64)

    a1, a2 = arc(i0, i1), arc(i1, i0)
    up = a1 if uv[a1, 1].mean() < uv[a2, 1].mean() else a2
    lid = uv[up]
    return lid[np.argsort(lid[:, 0])]


def _kill_zone(mc: MaskCache, pts: np.ndarray, feather_k: float) -> np.ndarray:
    """
    Lớp KHOÁ quanh một đa giác: **0 TUYỆT ĐỐI** bên trong, lên 1 MỀM ra ngoài.

    Cùng vai trò `lip_kill` với răng, và cùng lý do phải tồn tại thành một hàm riêng: một
    cửa cấm chỉ có giá trị khi nó cấm được TỪNG BIT. Hai tầng, và cả hai đều cần thiết:

        cứng   1 − fill(đa giác)                       0 chính xác, không có "gần 0"
        mềm    1 − feather(đa giác đã NỞ, cùng bán kính)  vành chuyển ra ngoài

    VÌ SAO TẦNG MỀM PHẢI DÙNG ĐA GIÁC ĐÃ NỞ. Nếu feather thẳng đa giác gốc thì tại đúng
    đường biên nó mới đạt ~0.5 — tức tầng mềm còn cho qua một nửa, rồi tầng cứng dập nốt
    phần đó về 0 bằng một BƯỚC NHẢY ngay tại biên. Một bậc thang trong lớp phấn là thứ mắt
    bắt được. Nở đa giác ra đúng bằng bán kính feather trước khi làm mềm thì tầng mềm đã
    tự về ~0 khi chạm biên, và tầng cứng chỉ còn dập một phần dư cỡ 1e-4 — vẫn ra 0 tuyệt
    đối mà không có bậc nào.
    """
    r = px(mc.face.ipd, feather_k)
    hard = _fill(mc.shape, pts)
    grown = cv2.dilate(hard, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r, r)))
    return np.clip((1.0 - feather(grown, r)) * (1.0 - hard), 0.0, 1.0).astype(np.float32)


#: Hai mép của bậc mềm trong `_eye_occluder`, tính trên ALPHA TÓC (0..1): dưới `LO` cho qua
#: trọn, trên `HI` cấm tuyệt đối. Đo 18/09 — alpha tóc trong giá đỡ mask phấn/kẻ trên tám ảnh
#: đối chứng (demo 1/19/33/7/14/25, ffhq_06151, syn_00586) là 0.00 % (< 0.005 %), nên cả dải
#: này nằm trên mức nhiễu của ảnh sạch và hai mask ở đó KHÔNG đổi một bit. Cố ý là hằng nội bộ,
#: không lên Control Center: đây là tham số DỰNG của một cửa cấm, không phải khẩu vị — thứ Đại
#: ca cần chỉnh (bật/tắt, độ mạnh) đã có núm `makeup_lid_occlude`.
_OCCLUDE_LO, _OCCLUDE_HI = 0.10, 0.40


def _eye_occluder(mc: MaskCache) -> "np.ndarray | None":
    """
    CỬA CHE CHẮN của hai mask mắt (MK-03/G1, 18/09) — hệ số CHO QUA 0..1: 1 = mí trống,
    0 = có TÓC nằm ĐÈ lên mí. `None` = không biết (thiếu model) ⇒ người gọi giữ nguyên mask.

    =========================================================================================
    VÌ SAO PHẢI CÓ — ĐO TRƯỚC KHI SỬA
    =========================================================================================
    `lid_mask` và `liner_mask` dựng hình hoàn toàn bằng LANDMARK: một dải suy từ bờ mi, cắt
    theo `clip_mask` (viền mặt). Không một bước nào hỏi «chỗ ấy có thật là mí không». Mà tóc
    mái rủ xuống nằm HẲN TRONG viền mặt, nên viền mặt không cứu được gì. Đo 18/09 ở 1200 px
    trên corpus FFHQ (tag `occlusion: bangs`, ảnh THẬT), phấn mắt + kẻ mắt kéo 100, «tóc chắc»
    = alpha tóc > 0.5 CỦA CHÍNH MẢNH CẮT mà pipeline chạy trên đó:

        ffhq_04100  mắt trái   39.69 % trọng số mask phấn nằm trên TÓC CHẮC, mask kẻ 4.64 %
                               Δ đỉnh TRÊN TÓC 38.64/255, 1064 pixel Δ > 4 trên tóc
        ffhq_19916  mắt trái    4.25 % mask phấn trên tóc, Δ đỉnh trên tóc 23.97/255, 211 pixel

    Tức lọn tóc vàng rủ qua mí bị NHUỘM theo màu phấn và bị KẺ một nét mực xuyên qua. Đây là
    lỗi người xem chỉ ra được ngay, không cần biết nó tên gì. Sau khi có cửa này, cả bốn con
    số ấy về ĐÚNG 0.00, còn tám ảnh đối chứng ra ảnh TRÙNG BIT (Δ = 0.00/255).

    =========================================================================================
    VÌ SAO CHỈ LẤY LỚP TÓC — VÀ VÌ SAO KHÔNG LẤY «PHẦN KHÔNG PHẢI MẶT» CỦA faceparse
    =========================================================================================
    Cách hiển nhiên là `1 − faceparse(SKIN + mày + mắt)`: cái gì parser không gọi là mặt thì
    coi là vật che. ĐO RỒI VÀ LOẠI — trên các ảnh ĐỐI CHỨNG (không có gì che mí) tỉ lệ ấy
    trong giá đỡ mask KẺ MẮT là:

        demo_train_1 12.51 %   demo_train_19 13.87 %   demo_train_33 39.65 %
        demo_train_7 48.62 %   demo_train_14 (nhắm) 49.95 %   demo_train_25 (nghiêng) 40.78 %

    và gần như toàn bộ phần dư đó là lớp BACKGROUND (`fp_bg` trùng `fp_notface` tới 0.01 %):
    EasyPortrait gọi HÀNG MI là nền. Lấy nó làm cửa che chắn là xoá nét kẻ trên MỌI ảnh bình
    thường — đúng cái bẫy «dựng cửa cấm từ lớp da» mà bản đồ scout đã cảnh báo. Hậu nghiệm
    thô của segmenter cũng không dùng thẳng được: mọi lớp đều có sàn softmax ~1.67 % ở khắp
    nơi, kể cả ảnh sạch.

    Thứ ĐO ĐƯỢC là sạch chỉ có một: `hair_alpha` — lớp tóc của selfie-segmenter đã trừ sàn
    (`makeup_hair_floor`), đã matting theo ảnh thật rồi feather. Nó cho ĐÚNG 0.00 % trên cả
    tám ảnh đối chứng (demo 1/19/33/7/14/25, ffhq_06151, syn_00586) và bật đúng chỗ tóc thật
    cắt qua mí. Hàng mi thật KHÔNG kích hoạt nó — đó là con số 0.00 % trên demo_train_7 (mắt
    mở, mi dày) và demo_train_14 (mắt nhắm), tức rủi ro «cửa che chắn ăn mất mi» đã được đo
    chứ không phải được hy vọng.

    =========================================================================================
    CÙNG HÀM VỚI NHUỘM TÓC, NHƯNG **KHÔNG** CÙNG MỘT LƯỢT SEGMENTER — GIÁ THẬT, ĐO 18/09
    =========================================================================================
    Bản đầu của ghi chú này viết «một ảnh chỉ trả tiền segmenter MỘT lần dù Đại ca vừa nhuộm
    tóc vừa đánh phấn». ĐO RA LÀ SAI, và sai theo cách không thể đúng được: nhuộm tóc gọi
    `hair_alpha(out, …, cache=frame_cache)` với dict của CẢ KHUNG và ảnh CẢ KHUNG
    (pipeline.py ~1052), còn cửa này gọi `hair_alpha(mc.bgr, …, cache=mc._cache)` với dict của
    MỘT MẶT và MẢNH CẮT của mặt ấy. Hai dict khác nhau giữ hai ẢNH khác nhau dưới cùng một tên
    khoá, nên không có gì được dùng chung. Đếm thẳng lượt `segment.segment` qua `pipeline.apply`
    trên demo_train_1:

        phấn mắt 100, núm = 0    0 lượt · pipeline  11.6 ms @1200 px ·  93.8 ms @3000 px
        phấn mắt 100, núm = 1    1 lượt · pipeline  55.9 ms @1200 px · 164.7 ms @3000 px
        phấn mắt + nhuộm tóc     2 lượt trên HAI ảnh: (590, 507) và (1200, 800)

    Ở KHỔ XUẤT (Photos Big Size 5464×8192, mảnh cắt 4672×4160): cửa này 370–396 ms/mặt lượt
    đầu, 0.00 ms các lượt sau (memo trong `MaskCache`), và cả chặng phấn mắt 1459 → 1852 ms.

    Vậy cái ĐÚNG là: cùng HÀM và cùng ĐỊNH NGHĨA «tóc ở đâu» (một `hair_alpha`, một
    `makeup_hair_floor`) — nên vẫn chỉ có MỘT vật mang sự thật ấy; nhưng KHÔNG cùng một lượt
    tính, và người dùng vừa nhuộm tóc vừa đánh phấn trả tiền segmenter HAI lần. Gộp được:
    phải đưa `frame_cache` và ảnh CẢ KHUNG xuống tới đây rồi cắt hộp mặt ra — việc ấy sửa chữ ký
    `makeup.apply` và `pipeline.py`, nằm ngoài tay MK-03, giao lại cho người giữ pipeline. Cho tới
    khi ấy, `_toc_engine` trong test_makeup_occlusion.py cố ý dựng alpha tóc ĐÚNG KIỂU engine đang
    dựng (trên mảnh cắt, qua `mc._cache`) — máy canh phải đo thứ engine THẬT SỰ thấy, kể cả khi
    thứ ấy còn đang tốn hơn mức cần.

    KHÔNG CHE ĐƯỢC: kính (không có ảnh thật nào trong corpus — 22 ảnh kính đều là ellipse vẽ
    thêm, và trên chúng lớp tóc đứng yên 0.00 %) và BÀN TAY (lớp body-skin của segmenter chỉ
    nhích 1.67 → 3.67 % trên ảnh ghép, không đủ để dựng một cửa cấm). Hai ca đó vẫn HỞ và
    được ghi ra đây thay vì được vờ như đã đóng.

    =========================================================================================
    VÌ SAO KHÔNG PHẢI `1 − alpha_tóc` MÀ LÀ MỘT NGƯỠNG MỀM
    =========================================================================================
    Bản đầu nhân thẳng `1 − alpha`. Đo lại trên ffhq_04100 (lần đo ấy dùng lớp tóc của KHUNG
    ĐẦY ĐỦ làm mốc, nên hai con số dưới đây chỉ so được VỚI NHAU): phần mask nằm trên tóc chắc
    tụt 38.85 → 6.61 %, nhưng Δ ĐỈNH trên tóc gần như không nhúc nhích — 134.97 → 134.64/255.
    Lý do số học: ở đúng mép sợi tóc alpha ≈ 0.5, nên `1 − alpha` vẫn CHO QUA một nửa, và
    một nét mực nửa cường độ vắt qua sợi tóc vàng thì mắt vẫn thấy nguyên. Đây đúng bài học
    `_kill_zone` đã trả giá ở lòng mắt (rò 6.9/255): một cửa cấm chỉ có giá trị khi nó cấm
    được TỪNG BIT.

    Nên cửa này là một BẬC MỀM: dưới `_OCCLUDE_LO` cho qua trọn, trên `_OCCLUDE_HI` cấm
    TUYỆT ĐỐI, ở giữa là smoothstep (không có bậc thang nào cho mắt bắt). Ngưỡng không phải
    số đẹp chọn bừa: alpha tóc trong giá đỡ hai mask trên tám ảnh đối chứng đọc 0.00 % (dưới
    0.005 %), tức cả dải 0.10–0.40 đều nằm HẲN trên mức nhiễu của ảnh sạch — chọn thấp hơn
    cũng không ăn thêm gì của ảnh sạch, mà cấm sớm hơn ở mép sợi.
    """
    if _kn(mc.t, "makeup_lid_occlude", 1.0) <= 1e-6:
        return None                                  # 0 = TẮT: đường cũ từng bit, để so A/B

    def make() -> "np.ndarray | None":
        # `mc._cache` là ô memo CỦA MỘT ẢNH — đúng hợp đồng `hair_alpha` đòi.
        toc = hair_alpha(mc.bgr, float(mc.face.ipd), mc.t, cache=mc._cache)
        if toc is None:
            return None
        manh = np.float32(min(max(_kn(mc.t, "makeup_lid_occlude", 1.0), 0.0), 1.0))
        cam = _smoothstep(toc, _OCCLUDE_LO, _OCCLUDE_HI)
        return np.clip(1.0 - cam * manh, 0.0, 1.0).astype(np.float32)

    return mc._memo("makeup:eye_occluder", make)


def lid_mask(mc: MaskCache, side: str, reach: float, wing: float,
             feather_k: float) -> np.ndarray:
    """
    Dải MÍ TRÊN của mắt `side` — memo "makeup:lid:*". Vùng DUY NHẤT của tab phải tự dựng.

    HÌNH DẠNG, ba bước, tất cả trong không gian mặt chuẩn (đơn vị IPD nên bất biến theo khổ):

      1. lấy bờ mi trên (`_upper_lid_uv`) — đường ĐÁY của dải, bám đúng bờ mi thật;
      2. với mỗi điểm trên đường đó dựng một điểm ĐỈNH cao hơn `h(u)`, trong đó
             h(u) = reach · (1 + wing·(s−0.5))          s = 0 ở khoé trong, 1 ở khoé ngoài
         nên `reach` là bề cao Ở GIỮA còn `wing` vuốt dày dần về đuôi mắt. Dải đều tăm tắp
         (wing = 0) là hình một miếng băng dán: không ai đánh phấn đều từ khoé tới đuôi.
      3. TRẦN LÀ CHÂN MÀY CỦA CHÍNH KHUÔN MẶT ĐÓ, không phải một con số. `h` bị cắt để đỉnh
         dải không vượt lên trên mép DƯỚI của hàng mày. Đo trên ba ảnh mẫu, khe mí→mày chỉ
         0.072–0.147 IPD — tức ở `reach` mặc định 0.22 thì gần như LUÔN là chân mày quyết
         định, và đó đúng là điều phải xảy ra: đánh phấn thật cũng tán hết bầu mắt rồi dừng
         dưới mày. Sàn `makeup_lid_floor` chỉ để mask không bao giờ rỗng ở mắt sụp mí.

    HAI CỬA CẤM, NHÂN VÀO SAU FEATHER — đây là bài học "trừ răng SAU feather" của son, chép
    nguyên vì nó đắt: trừ trước rồi làm mềm là cái vành mềm của feather rơi TRỞ LẠI lên đúng
    chỗ vừa trừ. Cấm 1: lòng trắng mắt. Cấm 2: chân mày. Cả hai dựng bằng `_kill_zone` trên
    ĐÚNG đa giác landmark mà overlay của app vẽ (`faceregions.region_polygon`), nên thứ Đại
    ca nhìn thấy trên màn hình đúng là thứ engine dùng để cấm.

    "CẤM" Ở ĐÂY LÀ 0 TUYỆT ĐỐI, KHÔNG PHẢI "GẦN 0" — xem `_kill_zone`. Bản đầu chỉ nhân
    `1 − region_mask` (mask đã feather 0.012 IPD) và đo được rò 6.9/255 vào LÒNG MẮT trên
    demo_train_33: tại đúng đường biên đa giác, mask feather mới chỉ đạt ~0.5, nên một nửa
    lớp phấn vẫn đi qua. Không nhìn ra được bằng mắt, nhưng nó là 6.9 chứ không phải 0 — và
    một cửa cấm "gần đúng" thì không chứng minh được gì cả.

    Nhân thêm `clip_mask` (viền mặt đã làm mềm) để dải không leo lên tóc mái, và `protect`
    theo đúng lệ mọi vùng của MaskCache.
    """
    key = f"makeup:lid:{side}:{reach:.4f}:{wing:.4f}:{feather_k:.4f}"

    def make() -> np.ndarray:
        face = mc.face
        lid = _upper_lid_uv(face, side)
        if len(lid) < 3:
            return np.zeros(mc.shape, np.float32)

        u = lid[:, 0]
        span = float(u.max() - u.min())
        s = (u - u.min()) / max(span, 1e-6)          # 0..1 theo u tăng dần
        if side == "r":
            s = 1.0 - s                              # khoé NGOÀI của mắt phải nằm ở u nhỏ nhất
        h = reach * (1.0 + wing * (s - 0.5))

        # Trần: mép DƯỚI của hàng mày (v lớn nhất của đa giác mày) — đo trên chính mặt này.
        v_ceil = float(FaceFrame(face).brow[side][:, 1].max())
        floor = _k(mc.t, "makeup_lid_floor")
        h = np.maximum(np.minimum(h, lid[:, 1] - v_ceil), floor)

        top = np.stack([u, lid[:, 1] - h], axis=1)
        poly_uv = np.concatenate([lid, top[::-1]], axis=0)
        m = _fill(mc.shape, face.from_canonical(poly_uv.astype(np.float64)))
        m = feather(m, px(face.ipd, feather_k))

        # SAU feather: hai cửa cấm + rào viền mặt + protect.
        for part in (f"eye_{side}", f"brow_{side}"):
            m = m * _kill_zone(mc, faceregions.region_polygon(face, part), feather_k)
        m = m * mc.clip_mask * mc.protect
        # CỬA CHE CHẮN, cũng sau feather và cùng một lý do: tóc mái nằm HẲN TRONG viền mặt nên
        # `clip_mask` không thấy nó. Xem `_eye_occluder` — đo trước khi sửa, MK-03/G1.
        occ = _eye_occluder(mc)
        if occ is not None:
            m = m * occ
        return m.astype(np.float32)

    return mc._memo(key, make)


#: Góc vuốt ĐUÔI kẻ mắt so với tiếp tuyến bờ mi ở khoé ngoài, độ. 28° là góc đuôi «cat-eye»
#: kinh điển (đuôi hướng lên phía đuôi mày, không chạy ngang ra thái dương và không dựng đứng).
#: Không lên núm: đây là hình dáng của một cử chỉ trang điểm, không phải thứ đo được theo mặt.
_LINER_WING_DEG = 28.0
#: Nhấc ĐÁY nét khỏi bờ mi (×IPD) — xem chú thích trong `liner_mask`.
_LINER_LIFT = 0.003


def liner_mask(mc: MaskCache, side: str, width: float, taper: float, wing: float,
               feather_k: float) -> np.ndarray:
    """
    NÉT KẺ MẮT MÍ TRÊN của mắt `side` — memo "makeup:liner:*". Nhóm thứ mười (05/09).

    HÌNH DẠNG, trong không gian mặt chuẩn (đơn vị IPD nên bất biến theo khổ):

      1. đường ĐÁY = bờ mi trên thật (`_upper_lid_uv`), từ khoé TRONG ra khoé NGOÀI;
      2. bề dày lên trên  h(s) = width · (taper + (1 − taper)·s)     s = 0 khoé trong, 1 khoé ngoài
         — nét mảnh ở khoé trong, dày dần về đuôi: đó là cách một cây kẻ đi trên mí thật, và
         một nét đều tăm tắp đọc ra là một cái vạch dán (cùng bài `makeup_lid_wing` của phấn);
      3. ĐUÔI (tuỳ chọn, `wing` = IPD): từ khoé ngoài kéo tiếp theo tiếp tuyến bờ mi, vuốt lên
         `_LINER_WING_DEG`, thon dần về một điểm. Đuôi là một tam giác nối liền thân nét, nên
         không có khớp nối nào lộ.

    VÌ SAO KHÔNG DÙNG `_kill_zone` CHO LÒNG MẮT như phấn mắt: đáy nét kẻ nằm ĐÚNG trên biên đa
    giác mắt, và vành mềm của `_kill_zone` (nở + feather) sẽ ăn hết nửa dưới của nét — tức xoá
    đúng chỗ nét kẻ đậm nhất. Nên ở đây lòng mắt bị cấm bằng tầng CỨNG thôi (`1 − fill(mắt)`, 0
    tuyệt đối trong lòng mắt): mép dưới của nét kẻ vì thế SẮC, và đó là đúng — kẻ mắt thật có
    mép dưới sắc (bám bờ mi) và mép trên mềm hơn. Chân mày thì vẫn `_kill_zone` (nó ở xa).

    Feather nhỏ (`feather_k` ≈ 0.006 IPD, bằng feather của lens) vì nét chỉ dày ~0.02 IPD: feather
    của phấn mắt (0.030) đặt lên nét này là nét biến mất.
    """
    key = f"makeup:liner:{side}:{width:.4f}:{taper:.4f}:{wing:.4f}:{feather_k:.4f}"

    def make() -> np.ndarray:
        face = mc.face
        lid = _upper_lid_uv(face, side)
        if len(lid) < 3:
            return np.zeros(mc.shape, np.float32)
        # Sắp từ khoé TRONG ra khoé NGOÀI. Mắt `l` (subject-left, u dương) có khoé ngoài ở u
        # lớn nhất — `_upper_lid_uv` đã sắp u tăng dần nên giữ nguyên; mắt `r` thì đảo.
        if side == "r":
            lid = lid[::-1]
        n = len(lid)
        s = np.linspace(0.0, 1.0, n)
        h = width * (taper + (1.0 - taper) * s)
        # Đáy nhấc lên `_LINER_LIFT` khỏi bờ mi: đáy đặt ĐÚNG trên biên đa giác mắt thì cửa cấm
        # cứng ăn mất nửa hàng pixel dưới cùng (đo 05/09 @900 px: mask mất ~30 % diện tích),
        # và với một nét chỉ 2–3 px đó là nửa nét. Nhấc 0.003 IPD ≈ 0,3 px ở khổ duyệt, 4 px ở
        # 40 MP — dưới ngưỡng nhìn ra một khe hở, trên ngưỡng cứu được hàng pixel ấy.
        lid = np.stack([lid[:, 0], lid[:, 1] - _LINER_LIFT], axis=1)
        top = np.stack([lid[:, 0], lid[:, 1] - h], axis=1)

        poly = [lid]
        if wing > 1e-4 and n >= 2:
            tang = lid[-1] - lid[-2]
            nrm = float(np.hypot(tang[0], tang[1]))
            if nrm > 1e-6:
                tang = tang / nrm
                a = np.deg2rad(_LINER_WING_DEG)
                # «Lên» trong không gian chuẩn là −v. Vuốt tiếp tuyến lên một góc `a`.
                huong = np.cos(a) * tang + np.sin(a) * np.array([0.0, -1.0])
                huong = huong / max(float(np.hypot(huong[0], huong[1])), 1e-6)
                dinh = lid[-1] + huong * wing
                poly.append(dinh[None, :])
        poly.append(top[::-1])
        poly_uv = np.concatenate(poly, axis=0)

        m = _fill(mc.shape, face.from_canonical(poly_uv.astype(np.float64)))
        m = feather(m, px(face.ipd, feather_k))
        # SAU feather: lòng mắt cấm CỨNG (xem docstring), chân mày cấm mềm, rào viền mặt.
        m = m * (1.0 - _fill(mc.shape, faceregions.region_polygon(face, f"eye_{side}")))
        m = m * _kill_zone(mc, faceregions.region_polygon(face, f"brow_{side}"), feather_k)
        # KHÔNG nhân `mc.protect` — ngoại lệ có đo. `protect` là một ĐĨA quanh mống mắt (1,15×
        # bán kính), và ở mắt thường (mí trên che một phần mống) cái đĩa ấy tràn LÊN TRÊN bờ mi,
        # đúng vào giữa nét kẻ: đo 05/09 trên demo_train_1 nét đứt thành hai khúc ở giữa mí. Thứ
        # protect sinh ra để giữ — mống mắt — đã được cửa cấm lòng mắt ở trên giữ tuyệt đối.
        m = m * mc.clip_mask
        # Cửa che chắn (MK-03/G1). CÓ nhân cho nét kẻ chứ không chỉ cho phấn: đo 18/09 trên
        # ffhq_04100 thì 7.36 % trọng số nét kẻ nằm trên tóc chắc, và một nét mực chạy xuyên lọn
        # tóc lộ hơn cả lớp phấn. Hàng mi KHÔNG bị ăn — lớp tóc đọc 0.00 % trong giá đỡ nét kẻ
        # trên cả sáu ảnh đối chứng, kể cả demo_train_7 (mi dày) và demo_train_14 (mắt nhắm).
        occ = _eye_occluder(mc)
        if occ is not None:
            m = m * occ
        return m.astype(np.float32)

    return mc._memo(key, make)


#: Bán kính (×IPD) của dải tần thấp mà ΔL «độ sáng theo màu son» được phép mang (port
#: multiply GPUPixel, xem `_lips`). Tách khỏi `makeup_shade_radius` (0.05) vì hai việc khác
#: nhau: `shade` cần bám MẢNG BÓNG của môi (cỡ 0.05), còn ΔL là «sắc tố hút sáng» — càng gần
#: một hằng trên cả môi càng đúng, chỉ cần tan ở mép. Quét 0.05/0.08/0.12/0.16 trên 9 ảnh gate
#: (amount 70, lõi đã co): tương quan gradient thấp nhất 0.9751/0.9756/0.9763/0.9770, ΔE tới
#: swatch ở 100 đổi ≤ 0.3 — tức bán kính KHÔNG phải thứ quyết định vân sống (mép mask mới là,
#: xem `_lip_core_eroded` ở gate 4); chọn 0.12 vì ΔL êm nhất mà ΔE chưa nhích. Cố ý là hằng
#: nội bộ, không lên Control Center: tham số DỰNG của phép lọc, không phải khẩu vị.
_LUM_FOLLOW_RADIUS = 0.12

#: Nới TRẦN mày: dịch mỗi đỉnh hàng trên LÊN thêm chừng này lần bề cao mày TẠI CHỖ ĐÓ.
#: Vì sao không thêm bốn id hàng-trên-nữa (68/104/69/108 và bản gương): bộ đó là hàng da
#: TRÊN mày (anatomy đặt tên BROW_ABOVE), lấy vào là mask ôm cả một dải trán — còn dịch đỉnh
#: theo bề cao mày thì trần chỉ nhích đủ để sợi mày dựng đứng (mọc vượt lên trên đường
#: landmark) không bị đa giác cắt ngang thân sợi. 0.15 đo bằng mắt trên crop phóng to: 0.10
#: còn cắt ngọn sợi ở demo mày rậm, 0.25 bắt đầu liếm vào bóng trán.
_BROW_RAISE = 0.15

#: Nở lõi mày (×IPD) TRƯỚC khi feather — cùng bài «nở trước, mềm sau» của `_kill_zone`:
#: feather thẳng đa giác gốc thì tại đúng biên chỉ đạt ~0.5, tức nửa cường độ nhuộm dừng
#: bằng một BẬC ngay trên rìa hàng mày. Nở ra trước thì vành mềm nằm hẳn NGOÀI lõi: trong
#: lõi xấp xỉ 1 (nhuộm đủ tay), ra ngoài tan dần về 0 — «cứng lõi, mềm mép».
_BROW_GROW = 0.008


def _spline_open(p: np.ndarray, seg: int = 6) -> np.ndarray:
    """
    Nội suy Catmull-Rom qua MỌI điểm của một đường MỞ — `seg` điểm con mỗi đoạn.

    Đây là chỗ «nhiều điểm hơn» thành sự thật: mesh 478 chỉ có 5 mốc mỗi hàng mày, nối thẳng
    5 mốc là một đường gãy 4 khúc và mask mang đúng 4 cái góc đó (nhìn rõ khi nhuộm đậm ở
    khổ xuất). Catmull-Rom đi QUA từng mốc (không phải xấp xỉ kiểu Bézier — mốc là landmark
    thật, trượt khỏi nó là trượt khỏi mày thật) và cho một đường cong C¹ ở giữa các mốc.
    Đầu mút kẹp bằng điểm gương (2·p₀ − p₁) — tiếp tuyến ở hai mút giữ nguyên hướng đoạn
    biên, không bị quặt vào trong.
    """
    n = len(p)
    if n < 3 or seg < 2:
        return p
    ext = np.vstack([2.0 * p[0] - p[1], p, 2.0 * p[-1] - p[-2]])
    ts = np.linspace(0.0, 1.0, seg, endpoint=False)
    out = []
    for i in range(n - 1):
        p0, p1, p2, p3 = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
        for u in ts:
            u2, u3 = u * u, u * u * u
            out.append(0.5 * ((2.0 * p1) + (-p0 + p2) * u
                              + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * u2
                              + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * u3))
    out.append(p[-1])
    return np.asarray(out)


def _brow_poly(face: Face, side: str) -> np.ndarray:
    """
    Đa giác HÀNG MÀY bên `side` dựng từ mesh 478 — thay đa giác 10 đỉnh gãy khúc cũ.

    Hai hàng lấy từ bảng có thứ tự của `anatomy` (đầu mày → đuôi mày): mép dưới `BROW_LO_*`,
    mép trên `BROW_UP_L`/`BROW_UP_R2`. LƯU Ý TÊN: bản gương của hàng trên là `BROW_UP_R2`
    chứ không phải `BROW_UP_R` — tên kia đã thuộc bảng list đời đầu (`anatomy.BROW_UP_R`, cùng id
    nhưng khác thứ tự); lấy nhầm là đa giác tự cắt. Cùng 10 id với SKELETON của bản cũ —
    thứ đổi không phải BỘ ID mà là ba phép trên chúng:

      1. TRẦN nới lên `_BROW_RAISE` × bề cao mày tại từng đỉnh — sợi mày dựng đứng không bị
         cắt ngang thân (xem chú thích hằng số);
      2. mỗi hàng nội suy Catmull-Rom thành ~25 điểm — biên cong theo dáng mày thật thay vì
         4 khúc thẳng (`_spline_open`);
      3. ghép hai đường mở thành vòng kín bằng phép «giữ chiều cho diện tích lớn hơn» —
         cùng thuật của `faceregions._join_open_pair`, viết tại chỗ vì faceregions là hạ
         tầng chung, không sửa nó cho riêng một stage.
    """
    lo_ids = anatomy.BROW_LO_L if side == "l" else anatomy.BROW_LO_R
    up_ids = anatomy.BROW_UP_L if side == "l" else anatomy.BROW_UP_R2
    lo = face.pts[list(lo_ids)].astype(np.float64)
    up = face.pts[list(up_ids)].astype(np.float64)
    up = up + _BROW_RAISE * (up - lo)          # nới trần theo bề cao mày TẠI CHỖ
    lo, up = _spline_open(lo), _spline_open(up)

    def area(q: np.ndarray) -> float:
        x, y = q[:, 0], q[:, 1]
        return float(abs(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))) / 2.0)

    return max([np.vstack([lo, up[::-1]]), np.vstack([lo, up])], key=area).astype(np.float32)


def brow_core(mc: MaskCache, side: str) -> np.ndarray:
    """
    Lõi CỨNG 0/1 của hàng mày — memo "makeup:brow_core:*", fill đa giác `_brow_poly`, chưa
    feather, chưa protect.

    Tách riêng vì `_brow` cần nó cho phân vị `ref`: mốc «da giữa sợi» phải lấy trên một TẬP
    ổn định. Lấy `mask_mềm > 0.5` như bản cũ thì nới núm feather là tập lấy phân vị teo/nở
    theo — cùng một khuôn mặt, hai giá trị núm, hai mốc ref khác nhau, tức núm làm mềm biên
    lại lén đổi cả CƯỜNG ĐỘ nhuộm. Lõi cứng thì ref chỉ phụ thuộc hình học khuôn mặt.
    """
    return mc._memo(f"makeup:brow_core:{side}",
                    lambda: _fill(mc.shape, _brow_poly(mc.face, side)))


def brow_mask(mc: MaskCache, side: str) -> np.ndarray:
    """
    Mask HÀNG MÀY bên `side` để ÁP MÀU — memo "makeup:brow:*". KHÔNG giao mask da.

    «Cứng lõi, mềm mép ngoài»: lõi `brow_core` nở `_BROW_GROW`·IPD rồi feather theo núm
    `makeup_brow_feather` (~0.020 IPD — gần gấp đôi feather chung 0.012 của đa giác
    landmark, vì chân mày không có đường viền giải phẫu sắc nào để bám: sợi thưa dần ra da,
    biên mask phải thưa theo). Nở TRƯỚC feather là bài chống bậc thang của `_kill_zone`.
    Núm nằm trong khoá memo theo đúng lệ MaskCache: đổi núm ở Control Center phải ra một
    mask khác thật, còn thanh trượt người dùng thì không có mặt ở đây.

    Không giao mask da là bắt buộc chứ không phải tiết kiệm: `masks.skin` cố ý TRỪ lông mày
    đi (mày không phải da), nên giao vào là mask mày còn lại gần bằng 0 và thanh dặm mày sẽ
    câm — đúng hình dạng lỗi mà cả file này ghi chép để tránh.
    """
    fk = _kn(mc.t, "makeup_brow_feather", 0.020)
    key = f"makeup:brow:{side}:{fk:.4f}"

    def make() -> np.ndarray:
        hard = brow_core(mc, side)
        g = px(mc.face.ipd, _BROW_GROW)
        grown = cv2.dilate(hard, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (g, g)))
        m = feather(grown, px(mc.face.ipd, fk))
        return (np.clip(m, 0.0, 1.0) * mc.protect).astype(np.float32)

    return mc._memo(key, make)


def _powder_gain(color, keep_l: float) -> np.ndarray:
    """
    Hệ số NHÂN của một lớp phấn có màu `color` (BGR 0..1) — ba số, không phụ thuộc pixel.

    ĐÂY LÀ CHỖ "MÀU NHÂN VỚI DA" TRỞ THÀNH MỘT CÔNG THỨC. Phấn thật là bột phủ lên da: nó
    LỌC ánh sáng phản xạ, tức nhân từng kênh, chứ không thay thế nó. Hệ quả nhìn thấy được:
    lỗ chân lông, sợi tơ, khối sáng-tối của gò má đi qua NGUYÊN VẸN theo tỉ lệ — vì một phép
    nhân với hằng số giữ nguyên mọi tỉ lệ tương phản. Phép đè (`màu·a + da·(1−a)`) thì làm
    ngược lại: càng đậm càng kéo mọi pixel về cùng một giá trị, nên chỗ đậm nhất là chỗ
    PHẲNG nhất — đó chính là "vệt sơn" mà mắt đọc ra ngay.

    `keep_l` bù lại phần độ sáng phép nhân ăn mất. Mọi kênh của một màu đều ≤ 1 nên nhân
    luôn làm trầm; với phấn mắt điều đó ĐÚNG (bột đậm thì lõm mí xuống, đó là cả tác dụng
    của nó) nên `keep_l` = 0, còn với phấn má thì trầm quá làm nửa mặt xỉn đi nên bù lại
    một phần. Phép bù là một hệ số VÔ HƯỚNG nhân vào cả ba kênh, nên nó KHÔNG phá tính chất
    "một phép nhân" — kết quả vẫn là một hệ số nhân duy nhất cho mỗi kênh.
    """
    c = np.clip(np.asarray(color, np.float32).reshape(3), 0.0, 1.0)
    # Luma Rec.709 theo THỨ TỰ BGR (convention của cả engine — xem core.py).
    y = float(0.0722 * c[0] + 0.7152 * c[1] + 0.2126 * c[2])
    k = float(np.clip(keep_l, 0.0, 1.0))
    return (c * ((1.0 - k) + k / max(y, 1e-3))).astype(np.float32)


def _multiply(bgr: np.ndarray, gain: np.ndarray, w: np.ndarray) -> np.ndarray:
    """
    `bgr × (1 + (gain−1)·w)`, chỉ ghi lại trong giá đỡ của `w`.

    Ghi có chọn lọc (`out[sel] = …`) chứ không nhân cả ảnh vì cùng lý do `_lips` làm vậy:
    ngoài giá đỡ mask, kết quả phải TRÙNG BIT với ảnh vào. Ở đây phép nhân với 1.0 vốn đã
    đúng bit trong float32, nhưng viết theo lệ chung để ngày ai đó thêm một bước phi tuyến
    vào giữa thì bất biến vẫn còn nguyên chỗ đứng của nó.
    """
    sel = w > 1e-5
    if not sel.any():
        return bgr
    out = bgr.copy()
    ww = w[sel][:, None]
    out[sel] = np.clip(bgr[sel] * (1.0 + (gain[None, :] - 1.0) * ww), 0.0, 1.0)
    return out


def zone(p, mc: MaskCache, index: int | None = None) -> np.ndarray:
    """
    UNION of every active LOCAL makeup region — so grain-match COVERS makeup (grain runs over
    the makeup area) and for the "Δ outside the union" gate. Lips; eyes: mascara + lens; cheeks,
    lid band, brows.

    KHỐI (highlight/contour) CỐ Ý KHÔNG CÓ MẶT Ở ĐÂY, và đây là ngoại lệ duy nhất của hàm
    này nên nó phải được viết ra. Hàm này trả lời một câu rất hẹp: "chỗ nào vừa bị PHỦ MỘT
    LỚP, tức chỗ nào mất kết cấu và cần grain trả lại". Bốn nhóm trên đúng là thế. Khối thì
    không: nó là một trường ÁNH SÁNG tần số rất thấp (bán kính `sculpt_blur` = 0.55 IPD),
    nó không lấy đi một hạt kết cấu nào — y hệt "Sculpt (Dodge & Burn)" bên tab Portrait,
    thứ cũng chưa bao giờ kéo grain theo. Khai nó vào đây là bắt grain phủ gần trọn khuôn
    mặt kể cả tóc và mắt lọt trong vòng oval, để chữa một thứ chưa từng hỏng.

    RĂNG (`teeth`, MK-02 18/09) đứng ngoài vì CÙNG lý do: giảm ố vàng co chroma, nâng sáng cộng
    một lượng L* theo trường trơn — vân men răng, kẽ răng (tần cao của L*) không mất gì để grain
    phải trả lại, và rắc hạt da lên răng là tự tạo một khuyết điểm mới.

    MẮT (`eye`, MK-03 18/09) đứng ngoài vì CÙNG lý do lần thứ ba: cả hai thanh chỉ co chroma và
    cộng L* theo trường trơn, mạch máu và vân mống đi qua nguyên biên độ. Rắc hạt DA lên lòng
    trắng thì còn tệ hơn: hạt da ở đó không giống bất cứ thứ gì có thật trong một con mắt.

    `index` chọn ĐÚNG bộ mà `apply` vừa vẽ cho khuôn mặt này (per-face, G2). Hai lời gọi phải
    đi cùng một chỉ số: lấy bộ khác là grain phủ lên một vùng chưa ai vẽ, còn gate 3 thì đo
    "rò ra ngoài vùng" trên một vùng không phải vùng vừa vẽ — sai theo cả hai chiều.

    Trả về mask ĐÃ GỒM vành lan `edge_soft` — vùng này phải là chính giá đỡ mà tầng render
    ghi lên, không phải một xấp xỉ: gate 3 đo "Δ ngoài hợp-vùng = 0" trên đúng nó, nên lấy
    lõi ở đây là gate tự tố cáo vành lan hợp lệ thành "rò ra ngoài".

    Mỗi nhóm gác cửa bằng CHÍNH amount của nó chứ không bằng `touched` chung: `touched` giờ
    là phép HOẶC của môi và mascara, mà zone-của-môi khi chỉ mascara bật là bắt grain phủ
    lên một đôi môi chưa hề được vẽ. Vùng mascara lấy từ `mascara.zone` — đúng GIÁ ĐỠ mà
    `mascara.apply` ghi lên (đã gồm phần nở dày), và nhờ `matte_cache=mc._cache` nó đọc lại
    matte đã suy luận lúc render, không tốn thêm một lượt model ~1.5 s/mắt nào.
    """
    out = np.zeros(mc.shape, np.float32)
    if p is None or not getattr(p, "enabled", True):
        return out
    g = for_face(p, index)
    if g is None or not getattr(g, "enabled", True):
        return out
    lips = getattr(g, "lips", None)
    if lips is not None and norm(getattr(lips, "amount", 0.0)) > 0.0:
        out = np.maximum(out, lip_mask_soft(mc, getattr(lips, "edge_soft", 0.0)))
    if max(_mascara_amounts(g)) > 0.0:
        m = g.mascara
        out = np.maximum(out, mascara.zone(
            mc.bgr, [mc.face],
            amount_l=getattr(m, "amount_l", 0.0), amount_r=getattr(m, "amount_r", 0.0),
            lower_l=getattr(m, "lower_l", 0.0), lower_r=getattr(m, "lower_r", 0.0),
            matte_cache=mc._cache, t=mc.t))
    a_l, a_r = _lens_amounts(g)
    for side, amt in (("l", a_l), ("r", a_r)):
        if amt > 0.0:
            out = np.maximum(out, iris_mask(mc, side))

    # ── Đợt 4 — má · dải mí · chân mày ──────────────────────────────────────────────
    t = mc.t
    b_l, b_r = _pair_amounts(g, "blush")
    if max(b_l, b_r) > 0.0:
        rise = _kn(t, "makeup_blush_rise", 0.30)
        spread = _kn(t, "makeup_blush_spread", 0.80)
        spread_u = _kn(t, "makeup_blush_spread_u", 0.70)
        for side, amt in (("l", b_l), ("r", b_r)):
            if amt > 0.0:
                out = np.maximum(out, blush_field(mc, side, rise, spread, spread_u))
    e_l, e_r = _pair_amounts(g, "eyeshadow")
    if max(e_l, e_r) > 0.0:
        reach = _kn(t, "makeup_lid_reach", 0.22)
        wing = _kn(t, "makeup_lid_wing", 0.55)
        fk = _kn(t, "makeup_lid_feather", 0.030)
        for side, amt in (("l", e_l), ("r", e_r)):
            if amt > 0.0:
                out = np.maximum(out, lid_mask(mc, side, reach, wing, fk))
    # ── 05/09 — kẻ mắt: cùng giá đỡ mà `_eyeliner` ghi lên (đã gồm đuôi theo `wing`) ──
    k_l, k_r = _pair_amounts(g, "eyeliner")
    if max(k_l, k_r) > 0.0:
        for side, amt in (("l", k_l), ("r", k_r)):
            if amt > 0.0:
                out = np.maximum(out, _liner_mask_of(g, mc, side, t))
    if _single_amount(g, "brow") > 0.0:
        for side in ("l", "r"):
            out = np.maximum(out, brow_mask(mc, side))
    return out


def _liner_mask_of(g, mc: MaskCache, side: str, t) -> np.ndarray:
    """Mask kẻ mắt theo ĐÚNG bộ núm + đuôi mà `_eyeliner` dùng — một chỗ dựng khoá, hai chỗ gọi."""
    ep = getattr(g, "eyeliner", None)
    duoi = norm(getattr(ep, "wing", 0.0)) * _kn(t, "makeup_liner_wing", 0.12) if ep is not None else 0.0
    return liner_mask(mc, side,
                      _kn(t, "makeup_liner_width", 0.026),
                      _kn(t, "makeup_liner_taper", 0.30),
                      duoi,
                      _kn(t, "makeup_liner_feather", 0.006))


# --------------------------------------------------------------------------------------
# Render
# --------------------------------------------------------------------------------------


#: Nhóm vẽ TỪ son trở đi trong `apply` (cộng `hair` — nhuộm tóc chạy ngoài vòng mặt, `apply_hair`): sáu bước trước son
#: không đọc chúng ⇒ ô «trước son» để chúng NGOÀI khoá (kéo lens/mascara/răng/mắt/tóc cũng trúng ô). Dời một bước lên
#: trước `_lips` thì phải bỏ nhóm của nó khỏi đây; nhóm MỚI không có tên ở đây tự vào khoá (chiều an toàn).
_SAU_SON = ("lips", "teeth", "eye", "lens", "mascara", "hair")


def apply(bgr: np.ndarray, face: Face, p, t, mc: MaskCache,
          index: int | None = None, memo=None) -> np.ndarray:
    """
    Áp cả nhóm makeup lên một mảnh mặt. Cường độ 0 / nhóm tắt ⇒ trả ĐÚNG mảng vào —
    không copy, không roundtrip màu, để bất biến preset-rỗng giữ được từng bit.

    `index` = thứ tự khuôn mặt trong `landmarks.detect()`; `None` = người gọi không biết, dùng
    bộ phẳng (hành vi trước 01/08, từng bit). Xem khối PER-FACE ở trên.

    THỨ TỰ TRONG STAGE LÀ THỨ TỰ CỦA MỘT CỬ CHỈ TRANG ĐIỂM THẬT, và nó có hệ quả đo được:

        khối (highlight/contour) → má → mày → phấn mắt → kẻ mắt → son → răng → lens → mascara

      · KHỐI ĐI ĐẦU vì nó là lớp nền: ngoài đời người ta đánh khối rồi mới phủ phấn màu lên
        trên. Đảo lại thì lượt dodge/burn đọc màu da ĐÃ nhuộm và đi nhấn sáng chính lớp phấn.
      · MÁ trước MẮT/MÔI chỉ vì thói quen nghề; ba vùng này không giao nhau nên thứ tự giữa
        chúng không đổi một pixel nào — nói ra để người sửa sau khỏi đi tìm một lý do sâu xa.
      · LENS TRƯỚC MASCARA là cặp DUY NHẤT thật sự chồng nhau: mi phủ lên mống mắt khi mắt
        lim dim, nên lens phải vẽ trước để sợi mi nằm đè lên nó — đúng như ngoài đời sợi mi
        che con ngươi chứ không phải ngược lại.
      · PHẤN MẮT trước MASCARA cùng lý do đó, chỉ khác chỗ chồng: bột phủ lên mí rồi mới
        chuốt mi, không ai rắc phấn lên hàng mi đã chuốt.

    Mỗi hàm con tự trả nguyên mảng vào khi phần của nó không có việc.

    `memo` (`preview_memo.MemoAnh` của MỘT mặt, làn X 25/09) — CHỈ khung tạm truyền (`pipeline._portrait`, khi dựng
    từ điểm neo): ô K=1 giữ trạng thái chuỗi NGAY TRƯỚC `_lips`. Kéo son 992 px thì sáu bước trước son (~13 ms, khối
    `_sculpt_color` 5,5) cho đúng một kết quả mỗi khung. Khoá = mọi nhóm trừ `_SAU_SON` + `lips.reduce_colour` (khử màu
    gốc đọc nó); `MemoAnh` so ĐỦ pixel vào ⇒ trúng ô là TRÙNG BIT. None (khung nét, xuất) ⇒ đường cũ từng lệnh.
    """
    if p is None or not getattr(p, "enabled", True):
        return bgr
    g = for_face(p, index)
    if not _groups_touched(g):
        return bgr
    lips = getattr(g, "lips", None)
    khoa = hit = None
    if memo is not None:
        khoa = (tuple(repr(getattr(g, f.name)) for f in dataclasses.fields(g) if f.name not in _SAU_SON),
                getattr(lips, "reduce_colour", None))
        hit = memo.get(bgr, khoa)
    if hit is not None:
        out = hit[0]
    else:
        out = _reduce_source_colour(bgr, face, g, t, mc)
        out = _sculpt_color(out, face, g, t, mc)
        out = _blush(out, face, g, t, mc)
        out = _brow(out, face, g, t, mc)
        out = _eyeshadow(out, face, g, t, mc)
        # KẺ MẮT sau PHẤN MẮT, trước SON/LENS/MASCARA (05/09): kẻ lên trên lớp phấn, rồi sợi mi
        # chuốt đè lên nét kẻ — đúng thứ tự cây cọ ngoài đời.
        out = _eyeliner(out, face, g, t, mc)
        if memo is not None and out is not bgr:     # sáu bước đều không làm gì ⇒ không có gì để nhớ
            memo.put(bgr, out, khoa)
    if lips is not None:
        out = _lips(out, face, lips, t, mc)
    # RĂNG sau SON (18/09): hai giá đỡ RỜI NHAU theo cấu trúc (son = 0 tuyệt đối ở lớp TEETH ≥
    # `makeup_teeth_thresh` 0.25; răng chỉ > 0 ở lớp TEETH ≥ `makeup_teeth_conf` 0.50) nên thứ tự
    # không đổi một pixel nào — đặt sau son chỉ vì đọc tự nhiên: tô môi rồi mới nhìn tới răng.
    out = _teeth(out, face, g, t, mc)
    # MẮT (MK-03, 18/09) TRƯỚC LENS: kính áp tròng đọc vân mống THẬT để giữ nó, nên nó phải
    # nhìn thấy mống ĐÃ nâng sáng chứ không phải ngược lại — và giá đỡ lòng trắng rời hẳn đĩa
    # mống nên phần «làm sáng lòng trắng» không đổi một pixel nào của lens dù xếp trước hay sau.
    out = _eye_enhance(out, face, g, t, mc)
    out = _iris_tools(out, face, g, t, mc)
    out = _lens(out, face, g, t, mc)
    return _mascara(out, face, g, t, mc)


def _blush(bgr: np.ndarray, face: Face, p, t, mc: MaskCache) -> np.ndarray:
    """
    Blush — a MULTIPLIED powder layer on the skin over the cheekbone peak, left and right
    independent.

    Người dùng thấy: hai gò má ửng lên đúng chỗ ngoài đời phấn má nằm, đậm nhạt hai bên kéo
    riêng được, mà lỗ chân lông và khối sáng-tối của má vẫn còn nguyên.

    BA QUYẾT ĐỊNH, cả ba đều là "chống vệt sơn":

    1. PHÉP NHÂN, KHÔNG PHẢI PHÉP ĐÈ (`_powder_gain`). Đây là ràng buộc được giao thẳng, và
       nó cũng đúng vật lý: bột phấn LỌC ánh sáng phản xạ chứ không thay thế nó. Vì nhân là
       phép giữ nguyên mọi tỉ lệ tương phản, mọi chi tiết của da đi qua nguyên vẹn.

    2. VÙNG BÁM GÒ MÁ THẬT (`blush_field`), không phải một đĩa tròn dán lên toạ độ trung
       bình. Mặt nghiêng thì gò má bên xa co lại theo phối cảnh, và vùng phải co theo — đó
       là cả lý do `frame_region` tồn tại.

    3. TRỌNG SỐ PER-PIXEL LÀ mask × cường độ CỦA CHÍNH BÊN ĐÓ. Đèn key hiếm khi rọi đều hai
       gò má, nên một thanh áp đều hai bên là chỉnh vừa bên này thì quá tay bên kia (spec
       D.16). Hai mảng gộp bằng `maximum` chứ không cộng: hai vùng má không giao nhau ở
       khuôn mặt thẳng, nhưng ở mặt quay mạnh thì mép trong của chúng có thể chạm nhau, và
       cộng ở đó cho một sống mũi đỏ đúng bằng tổng hai bên.
    """
    a_l, a_r = _pair_amounts(p, "blush")
    if max(a_l, a_r) <= 0.0:
        return bgr
    bp = getattr(p, "blush", None)
    if bp is None:
        return bgr

    rise = _kn(t, "makeup_blush_rise", 0.30)
    spread = _kn(t, "makeup_blush_spread", 0.80)
    spread_u = _kn(t, "makeup_blush_spread_u", 0.70)
    w = np.zeros(mc.shape, np.float32)
    for side, amt in (("l", a_l), ("r", a_r)):
        if amt > 0.0:
            w = np.maximum(w, blush_field(mc, side, rise, spread, spread_u) * np.float32(amt))
    if float(w.max()) <= 1e-4:
        return bgr

    w = w * np.float32(_kn(t, "makeup_blush_max", 0.42))
    gain = _powder_gain(getattr(bp, "color", None) or [0.5, 0.5, 0.5],
                        _kn(t, "makeup_blush_keep_l", 0.55))
    return _multiply(bgr, gain, w)


def _eyeshadow(bgr: np.ndarray, face: Face, p, t, mc: MaskCache) -> np.ndarray:
    """
    Phấn mắt — dải mí trên, hai mắt độc lập (đợt 4).

    Người dùng thấy: bầu mắt trên có một lớp phấn tan dần lên phía chân mày, dày hơn về đuôi
    mắt; nếp mí và bóng hốc mắt vẫn còn, không hạt phấn nào rơi vào lòng trắng hay leo lên mày.

    PHÉP NHÂN THUẦN, `keep_l` = 0 — khác má hồng đúng ở chỗ này và đó là chủ ý. Phấn mắt
    ĐƯỢC PHÉP làm trầm: cả tác dụng của nó là tạo chiều sâu cho hốc mắt, và bù lại độ sáng
    là lấy đi đúng thứ người ta bôi nó lên để có. Hệ quả tự nhiên: một màu champagne (sáng)
    gần như chỉ nhuộm, một màu khói (tối) vừa nhuộm vừa lõm — không cần thêm một tham số nào
    để nói ra điều đó, chính độ sáng của màu đã nói.

    Hình dạng và hai cửa cấm nằm trong `lid_mask` — đọc docstring hàm đó trước khi sửa gì ở
    đây; phần render này cố tình chỉ còn ba dòng.
    """
    a_l, a_r = _pair_amounts(p, "eyeshadow")
    if max(a_l, a_r) <= 0.0:
        return bgr
    ep = getattr(p, "eyeshadow", None)
    if ep is None:
        return bgr

    reach = _kn(t, "makeup_lid_reach", 0.22)
    wing = _kn(t, "makeup_lid_wing", 0.55)
    fk = _kn(t, "makeup_lid_feather", 0.030)
    w = np.zeros(mc.shape, np.float32)
    for side, amt in (("l", a_l), ("r", a_r)):
        if amt > 0.0:
            w = np.maximum(w, lid_mask(mc, side, reach, wing, fk) * np.float32(amt))
    if float(w.max()) <= 1e-4:
        return bgr

    w = w * np.float32(_kn(t, "makeup_lid_max", 0.45))
    gain = _powder_gain(getattr(ep, "color", None) or [0.5, 0.5, 0.5], 0.0)
    return _multiply(bgr, gain, w)


def _eyeliner(bgr: np.ndarray, face: Face, p, t, mc: MaskCache) -> np.ndarray:
    """
    Kẻ mắt mí trên — nhóm thứ mười (05/09). Người dùng thấy: một nét sẫm bám sát bờ mi trên,
    mảnh ở khoé trong, dày dần về đuôi mắt, có đuôi vuốt lên nếu kéo «Đuôi mắt»; không một
    pixel nào rơi vào lòng trắng, không leo lên mày.

    PHÉP ĐÈ TRONG Lab, KHÔNG PHẢI PHÉP NHÂN — ngoại lệ có chủ ý so với má/mí/mày. Ba nhóm kia
    là BỘT phủ lên da nên nhân (lọc ánh sáng); kẻ mắt là MỰC/GEL PHỦ ĐẶC: nó che da chứ không
    nhuộm da, và chỗ nó đậm nhất ĐÚNG LÀ chỗ phẳng nhất — đó là bản chất của một nét kẻ, không
    phải lỗi «vệt sơn». Đè trong Lab (L*, a*, b* cùng kéo về màu kẻ) với trần `makeup_liner_max`
    < 1 để nét vẫn còn một chút chuyển sáng dọc bờ mi — kẻ 100% đặc là nét vẽ bằng bút bi.

    Ghi lại CHỈ trong giá đỡ mask (`out[sel] = …`) — cùng lý do `_lips`: Lab↔BGR không bit-exact.
    """
    a_l, a_r = _pair_amounts(p, "eyeliner")
    if max(a_l, a_r) <= 0.0:
        return bgr
    ep = getattr(p, "eyeliner", None)
    if ep is None:
        return bgr

    w = np.zeros(mc.shape, np.float32)
    for side, amt in (("l", a_l), ("r", a_r)):
        if amt > 0.0:
            w = np.maximum(w, _liner_mask_of(p, mc, side, t) * np.float32(amt))
    if float(w.max()) <= 1e-4:
        return bgr

    alpha = w * np.float32(_kn(t, "makeup_liner_max", 0.90))
    c = np.asarray(getattr(ep, "color", None) or [20 / 255, 22 / 255, 26 / 255],
                   np.float32).reshape(1, 1, 3)
    tgt = cv2.cvtColor(np.clip(c, 0.0, 1.0), cv2.COLOR_BGR2Lab)[0, 0]

    sel = alpha > 1e-5
    lab = to_lab(bgr)
    out_lab = lab.copy()
    for ch in range(3):
        out_lab[:, :, ch] = lab[:, :, ch] + (float(tgt[ch]) - lab[:, :, ch]) * alpha
    conv = cv2.cvtColor(out_lab, cv2.COLOR_Lab2BGR)
    out = bgr.copy()
    out[sel] = np.clip(conv[sel], 0.0, 1.0)
    return out


def _brow(bgr: np.ndarray, face: Face, p, t, mc: MaskCache) -> np.ndarray:
    """
    Dặm mày — làm ĐẬM sợi mày đã có, KHÔNG đổ một mảng tối lên hàng mày.

    Người dùng thấy: chân mày dày và rõ hơn, mà vẫn ra SỢI — không phải hai con sâu.

    =========================================================================================
    VÌ SAO ĐÂY KHÔNG PHẢI MỘT PHÉP TÔ MÀU
    =========================================================================================
    Mask mày là một đa giác ĐẶC. Nhuộm đều cả đa giác thì sợi và da giữa sợi bị kéo về cùng
    một giá trị — tức tương phản làm nên "sợi" bị XOÁ chứ không tăng, và cái còn lại là một
    vệt dán. Đó là lỗi nhìn ra ngay, và nó là lý do hàm này đo trước rồi mới vẽ:

        mốc `ref`   phân vị `makeup_brow_ref_pct` của L* TRONG mask = mức DA GIỮA SỢI
        độ-sợi  d   = clip((ref − L)/span, 0, 1)   — 0 ở da, 1 ở sợi tối nhất
        trọng số    hw = d^gamma

    Phải là phân vị CAO (88%) chứ không phải trung vị: trong một hàng mày phần lớn pixel LÀ
    sợi, nên trung vị chính là màu sợi — lấy nó làm mốc thì d ≈ 0 ở khắp nơi và thanh trượt
    câm ở đúng những khuôn mặt mày rậm nhất. Loại câm-có-điều-kiện đó khó lần ra nhất.

    =========================================================================================
    GAMMA ĐỔI THEO CHÍNH THANH TRƯỢT — ĐÓ LÀ CÂY CHÌ DẶM MÀY
    =========================================================================================
        gamma = gamma_hi + (gamma_lo − gamma_hi)·amount        (hi > lo)

    Kéo NHẸ: gamma cao ⇒ chỉ sợi đậm nhất ăn màu, đúng động tác dặm nhẹ.
    Kéo HẾT: gamma thấp ⇒ da giữa sợi CŨNG ăn màu, tức lấp khoảng trống — đúng động tác tô
    mạnh. Không có vế thứ hai thì mày thưa mãi thưa dù kéo tới đâu, và nửa trên của thanh
    trượt chỉ còn làm đậm chứ không làm đầy. Đây chính là hành vi mà `BrowParams` đã hứa từ
    lúc khai params, và đợt này là lần đầu nó có thật.

    Vế MÀU (`makeup_brow_tint`) kéo a*/b* của SỢI về màu chì, cùng trọng số `hw` — nên da
    giữa sợi không bị nhuộm ở mức kéo nhẹ. Ghi lại chỉ trong giá đỡ mask, đúng lệ `_lips`.
    """
    amount = _single_amount(p, "brow")
    if amount <= 0.0:
        return bgr
    bp = getattr(p, "brow", None)
    if bp is None:
        return bgr

    m = np.maximum(brow_mask(mc, "l"), brow_mask(mc, "r"))
    # Phân vị ref lấy trên LÕI CỨNG trước feather, không phải `m > 0.5`: mask mềm nở/teo
    # theo núm feather, mà mốc «da giữa sợi» thì không được phép đổi theo độ mềm biên —
    # xem docstring `brow_core`.
    core = np.maximum(brow_core(mc, "l"), brow_core(mc, "r")) > 0.5
    if not core.any():
        return bgr

    lab = to_lab(bgr)
    L, a, b = lab[:, :, 0], lab[:, :, 1], lab[:, :, 2]

    ref = float(np.percentile(L[core], _k(t, "makeup_brow_ref_pct")))
    span = max(_kn(t, "makeup_brow_span", 18.0), 1e-3)
    d = np.clip((ref - L) / span, 0.0, 1.0)

    g_hi = _kn(t, "makeup_brow_gamma_hi", 1.70)
    g_lo = _kn(t, "makeup_brow_gamma_lo", 0.75)
    gamma = np.float32(g_hi + (g_lo - g_hi) * amount)
    w = np.power(d, gamma).astype(np.float32) * m * np.float32(amount)

    out_lab = lab.copy()
    out_lab[:, :, 0] = np.clip(L - w * np.float32(_kn(t, "makeup_brow_dark", 16.0)),
                               0.0, 100.0)

    tint = _kn(t, "makeup_brow_tint", 0.55)
    if tint > 0.0:
        c = np.asarray(getattr(bp, "color", None) or [0.5, 0.5, 0.5], np.float32).reshape(1, 1, 3)
        tgt = cv2.cvtColor(np.clip(c, 0.0, 1.0), cv2.COLOR_BGR2Lab)[0, 0]
        aw = w * np.float32(tint)
        out_lab[:, :, 1] = a + (float(tgt[1]) - a) * aw
        out_lab[:, :, 2] = b + (float(tgt[2]) - b) * aw

    sel = w > 1e-5
    if not sel.any():
        return bgr
    conv = cv2.cvtColor(out_lab, cv2.COLOR_Lab2BGR)
    out = bgr.copy()
    out[sel] = np.clip(conv[sel], 0.0, 1.0)
    return out


def _sculpt_color(bgr: np.ndarray, face: Face, p, t, mc: MaskCache) -> np.ndarray:
    """
    Highlight + Contour of the Makeup tab — SHAPED, TINTED dodge/burn (one shared region
    system with Portrait's Sculpt).

    Người dùng thấy: sống mũi và vùng dưới mắt sáng lên với sắc phấn đã chọn, viền hàm và
    hai bên cánh mũi trầm xuống với sắc bóng đã chọn — mặt gọn và có khối, không một mép nào.

    =========================================================================================
    HÌNH LẤY TỪ `dodgeburn.sculpt_fields`, KHÔNG DỰNG LẠI MỘT BẢNG VÙNG THỨ HAI
    =========================================================================================
    Đó là cửa CHÍNH THỨC mà `dodgeburn` mở ra cho việc này (đọc docstring hàm đó). Nhờ vậy
    hai thanh ở đây phủ ĐÚNG những chỗ "Sculpt (Dodge & Burn)" bên tab Portrait đã tinh
    chỉnh, dùng chung `sculpt_blur`, chung rào viền mặt, chung cả bản memo — bật cả hai
    KHÔNG tốn gấp đôi. Một hệ khối duy nhất; hai bảng vùng là hai bảng sẽ trôi khỏi nhau.

    =========================================================================================
    HAI THANH NÀY TỰ LÀM SÁNG/TỐI — CHÚNG KHÔNG CHỜ SLIDER BÊN PORTRAIT
    =========================================================================================
    Bản khai đợt 2 định nghĩa chúng là "kênh MÀU cộng vào phần dodge/burn của Sculpt". Nghe
    gọn, nhưng hệ quả là: Sculpt bên Portrait để 0 (và nó MẶC ĐỊNH là 0) thì ở đây không có
    gì để nhuộm, và cả hai thanh CÂM. Câm có điều kiện — chạy được trên máy người này, không
    chạy trên máy người kia — là loại hỏng khó lần ra nhất, nên đợt 4 cắt bỏ hẳn sự phụ
    thuộc đó: `amount` mang cả hai vế, độ sáng VÀ sắc.

    Bật cả hai tab thì hai lớp CỘNG nhau, đúng như hai lượt đánh khối chồng lên nhau ngoài
    đời, và mỗi lớp có trần cứng riêng (`sculpt_max_l` / `makeup_sculpt_max_l`) nên vẫn đo
    được từng vế đóng góp bao nhiêu.

    =========================================================================================
    MỘT LƯỢT, KHÔNG PHẢI HAI
    =========================================================================================
    Dodge và burn gộp vào MỘT trường `gain` rồi áp một lần — nếu áp hai lượt liên tiếp thì
    lượt sau chạy trên kết quả của lượt trước, và ở chỗ hai vùng chạm nhau (cánh mũi giáp
    vùng T) biên độ NHÂN lên chứ không cộng lại. Đây là bài học đã ghi trong `dodgeburn.sculpt`,
    chép sang vì nó đúng ở đây từng chữ.

    Phần sắc: hai trọng số `wh`, `wc` được CHUẨN HOÁ khi tổng vượt 1, để ở dải hẹp mà hai
    vùng chồng nhau, phép dịch a*/b* vẫn là một tổ hợp lồi — không thì màu bắt sáng và màu
    bóng cộng dồn và cho ra một sắc không có trong bảng nào.
    """
    a_h = _single_amount(p, "highlight")
    a_c = _single_amount(p, "contour")
    if max(a_h, a_c) <= 0.0:
        return bgr

    dodge, burn = dodgeburn.sculpt_fields(face, t, mc)
    g_h = _kn(t, "makeup_sculpt_hl_gain", 0.13) * a_h
    g_c = _kn(t, "makeup_sculpt_ct_gain", 0.15) * a_c

    gain = np.zeros(mc.shape, np.float32)
    if a_h > 0.0:
        gain += dodge * np.float32(g_h)
    if a_c > 0.0:
        gain -= burn * np.float32(g_c)

    lab = to_lab(bgr)
    cap = max(0.0, _kn(t, "makeup_sculpt_max_l", 5.0))
    # `_gain_to_delta_l` là hàm nội bộ của `dodgeburn` và được gọi từ đây CÓ CHỦ Ý: nó là
    # phép quy đổi "nhân độ sáng ↦ dịch L*" mà cả hệ khối dùng chung (xem đầu dodgeburn.py).
    # Chép hai dòng đó sang đây là dựng nguồn sự thật thứ hai cho đúng cái đẳng thức mà mọi
    # con số gain của cả hai tab đang được hiểu theo.
    delta = np.clip(dodgeburn._gain_to_delta_l(lab[:, :, 0], gain), -cap, cap)

    out_lab = lab.copy()
    out_lab[:, :, 0] = np.clip(lab[:, :, 0] + delta, 0.0, 100.0)

    tint = _kn(t, "makeup_sculpt_tint", 0.35)
    wh = dodge * np.float32(a_h * tint) if (a_h > 0.0 and tint > 0.0) \
        else np.zeros(mc.shape, np.float32)
    wc = burn * np.float32(a_c * tint) if (a_c > 0.0 and tint > 0.0) \
        else np.zeros(mc.shape, np.float32)
    tot = wh + wc
    over = tot > 1.0
    if over.any():
        scale = np.where(over, 1.0 / np.maximum(tot, 1e-6), 1.0).astype(np.float32)
        wh, wc = wh * scale, wc * scale
    if float(tot.max()) > 0.0:
        a, b = lab[:, :, 1], lab[:, :, 2]
        hl_t = _lab_target(getattr(p, "highlight", None))
        ct_t = _lab_target(getattr(p, "contour", None))
        out_lab[:, :, 1] = a + (hl_t[0] - a) * wh + (ct_t[0] - a) * wc
        out_lab[:, :, 2] = b + (hl_t[1] - b) * wh + (ct_t[1] - b) * wc

    sel = (np.abs(delta) > 1e-4) | (tot > 1e-5)
    if not sel.any():
        return bgr
    conv = cv2.cvtColor(out_lab, cv2.COLOR_Lab2BGR)
    out = bgr.copy()
    out[sel] = np.clip(conv[sel], 0.0, 1.0)
    return out


# =================================================================================================
# GIỚI HẠN GAM MÀU CỦA SON — MK-01
# =================================================================================================
#
# CƠ CHẾ HỎNG ĐÃ ĐO: son trầm ở amount 100 đòi một màu KHÔNG TỒN TẠI trong sRGB. Swatch «đỏ gạch»
# có chroma C*≈53 định nghĩa ở L*41, nhưng `_lips` áp nó lên pixel L* 15–35 (khe môi, bóng khoé
# miệng — nơi `shade` còn NHÂN chroma lên tới ×1.18 và `makeup_lum_follow` hạ thêm ~10 L*). Ở L*25
# gam sRGB theo hướng đỏ-cam chỉ chứa C*≈45. `cv2.cvtColor(Lab2BGR)` bản float KHÔNG trả số âm
# như người ta tưởng — nó KẸP TỪNG KÊNH trong RGB tuyến tính rồi mới gamma (đo 18/09: Lab(10,40,30)
# → B=G=0.000). Kẹp từng kênh là phép chiếu SAI HƯỚNG: nó nâng kênh âm lên 0 ⇒ L* của pixel TĂNG
# (khe môi nông đi — «mất nếp»), và sắc độ trượt về phía màu sơ cấp đỏ. Phía trên cũng vậy: đốm bắt
# sáng L*95 bị kéo a*/b* 80 % về màu son ⇒ R > 1 ⇒ kẹp ⇒ đốm sáng TỐI ĐI và nhuốm màu.
#
# CÁCH CHỮA: giữ NGUYÊN L* và NGUYÊN sắc độ (tỉ lệ a*:b*), chỉ co CHROMA về trong gam — «soft gamut
# map» trong chính không gian trộn. L* không đổi một bit nên nếp môi, đốm sáng, khe miệng đứng
# ngoài phép này theo cấu trúc (gate 4 đo gradient L*), răng vốn đã mask 0. Biên gam tìm bằng CHIA
# ĐÔI trên hệ số chroma k (Lab→RGB tuyến tính tự viết, vì bản của OpenCV giấu mất phần ngoài gam);
# chỉ chạy trên pixel TRONG giá đỡ son VÀ đang ngoài/sát biên gam — son nhạt gần như không pixel nào.
#
# GỐI MỀM + SÀN THEO PIXEL GỐC: chroma đi nguyên tới `knee`·C_max rồi nén tiệm cận về C_max (cùng
# dạng `_soft_cap`, đạo hàm liên tục ⇒ không có đường gãy chroma). Điểm bắt đầu nén của TỪNG pixel
# là max(knee, C_gốc/C_max): pixel gốc vốn đã sát biên gam (bóng khe môi có kênh B≈0, son đỏ có sẵn
# trong ảnh) KHÔNG bị nhạt đi khi son chưa thêm gì cho nó ⇒ amount→0 liên tục về ảnh gốc, và mép
# mask (w→0) không lộ viền của riêng phép giới hạn.


_XYZ2RGB_LIN = np.array([[3.240479, -1.537150, -0.498535],
                         [-0.969256, 1.875991, 0.041556],
                         [0.055648, -0.204043, 1.057311]], np.float32)
# Dung sai «trong gam» ở RGB TUYẾN TÍNH. BGR→Lab float của OpenCV là xấp xỉ spline, nên pixel
# sRGB HỢP LỆ đi qua nó rồi qua bộ đổi chính xác dưới đây vẫn lệch ra ngoài khối một chút. Đo
# 18/09 trên 3 triệu pixel 8-bit có ít nhất một kênh = 0 hoặc 1: phía dưới lệch tới −1.4e-5 ở
# L* < 2 và −1.4e-4 ở L* ≥ 20 — sai số TỈ LỆ với độ lớn XYZ (hệ số cần ≤ 8.1e-4 khi cộng sàn
# 2e-5); phía trên lệch tới +5.8e-4. Một ngưỡng PHẲNG 5e-4 thì ở khe môi L* 5 (Y = 0.0055) là
# nới tới 10 % — ngoài gam rõ mà vẫn lọt về phép kẹp từng kênh. Nên: sàn nhỏ + phần tỉ lệ.
_GAMUT_EPS_LO_ABS = 2e-5
_GAMUT_EPS_LO_REL = 1e-3
_GAMUT_EPS_HI = 6e-4
_GAMUT_ITERS = 9          # chia đôi 9 lượt ⇒ sai số biên ≤ k_hi/512 ≈ 0.2 % chroma


def _lab_in_gamut(fy: np.ndarray, Y: np.ndarray, a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """
    True ở pixel mà Lab(L*, a*, b*) nằm trong khối sRGB — công thức Lab→XYZ→RGB TUYẾN TÍNH, cùng
    hằng số D65 với OpenCV. Nhận `fy`, `Y` tính sẵn vì L* không đổi suốt các lượt chia đôi.
    """
    fx = fy + a * np.float32(1.0 / 500.0)
    fz = fy - b * np.float32(1.0 / 200.0)
    X = np.where(fx <= 0.206893, (fx - 16.0 / 116.0) / 7.787, fx * fx * fx) * np.float32(0.950456)
    Z = np.where(fz <= 0.206893, (fz - 16.0 / 116.0) / 7.787, fz * fz * fz) * np.float32(1.088754)
    M = _XYZ2RGB_LIN
    lo = -(_GAMUT_EPS_LO_ABS + _GAMUT_EPS_LO_REL * np.maximum(np.maximum(X, Y), Z))
    ok = np.ones(fy.shape, bool)
    for r in range(3):
        ch = M[r, 0] * X + M[r, 1] * Y + M[r, 2] * Z
        ok &= (ch >= lo) & (ch <= 1.0 + _GAMUT_EPS_HI)
    return ok


def _gamut_limit(lab_new: np.ndarray, lab_src: np.ndarray, knee: float) -> np.ndarray | None:
    """
    Co chroma của các pixel Lab (N×3) về trong gam sRGB, GIỮ L* và sắc độ. Trả `None` khi không
    pixel nào cần đổi (đường son nhạt: không ghi lại gì ⇒ trùng bit với bản trước MK-01).

    `lab_src` = Lab GỐC của cùng pixel — chỉ dùng chroma của nó làm sàn (xem khối ghi chú trên).
    `knee` ∈ (0, 1]: tỉ lệ C_max bắt đầu nén; 1.0 = giới hạn cứng (vẫn giữ sắc độ và L*). Người
    gọi đã chặn `knee` = 0 (đường cũ, kẹp từng kênh) trước khi vào đây.

    KHÔNG KẸP SÀN 0.5 NỮA (vá 18/09). Bản đầu mở đầu bằng `np.clip(knee, 0.5, 1.0)` trong khi núm
    khai 0.0–1.0 bước 0.05: chín nấc 0.05–0.45 ra ảnh TRÙNG BIT với 0.50, tức chín vị trí chết
    trên một cái núm — và help của núm đi mô tả cái tật ấy («0 < núm < 0.5 được coi là 0.5») thay
    vì sửa nó. Dưới 0.5 công thức vẫn định nghĩa tốt và vẫn ĐƠN ĐIỆU: `t0` của từng pixel là
    `max(knee, C_gốc/C_max)`, nên sàn-theo-pixel vẫn giữ nguyên chroma vốn có của ảnh và chỉ phần
    son THÊM VÀO mới bị nén sớm hơn. Ý nghĩa của cả dải vì thế là một câu duy nhất: nén bắt đầu
    ở đâu — 1.0 muộn nhất (chỉ chặn đúng biên gam), 0.05 sớm nhất (son trầm nhạt đi thấy rõ).
    """
    knee = float(np.clip(knee, 0.01, 1.0))
    L = lab_new[:, 0]
    a = lab_new[:, 1]
    b = lab_new[:, 2]
    low = L <= 7.9996248
    fy = np.where(low, 7.787 * (L / 903.3) + 16.0 / 116.0, (L + 16.0) / 116.0).astype(np.float32)
    Y = np.where(low, L / 903.3, fy * fy * fy).astype(np.float32)

    # Lượt 1 — ai còn trong gam ở k = 1/knee thì chroma của nó ≤ knee·C_max: đứng ngoài hẳn.
    k_hi = np.float32(1.0 / knee)
    need = ~_lab_in_gamut(fy, Y, a * k_hi, b * k_hi)
    if not need.any():
        return None
    idx = np.nonzero(need)[0]
    fy_n, Y_n, a_n, b_n = fy[idx], Y[idx], a[idx], b[idx]
    # Xám cùng L* mà còn ngoài gam (L* > 100 sau gloss) thì co chroma không cứu được — để nguyên
    # cho phép kẹp cuối, đừng biến nó thành trắng bệt.
    zero = np.zeros_like(a_n)
    fix = _lab_in_gamut(fy_n, Y_n, zero, zero)
    if not fix.any():
        return None
    idx, fy_n, Y_n, a_n, b_n = idx[fix], fy_n[fix], Y_n[fix], a_n[fix], b_n[fix]

    lo = np.zeros(idx.shape, np.float32)
    hi = np.full(idx.shape, k_hi, np.float32)
    for _ in range(_GAMUT_ITERS):
        mid = (lo + hi) * np.float32(0.5)
        ok = _lab_in_gamut(fy_n, Y_n, a_n * mid, b_n * mid)
        lo = np.where(ok, mid, lo)
        hi = np.where(ok, hi, mid)
    # `lo` = hệ số lớn nhất ĐÃ KIỂM là trong gam ⇒ C_max = lo·C_new; x = C_new/C_max = 1/lo.
    c_new = np.hypot(a_n, b_n)
    c_max = np.maximum(lo * c_new, 1e-6)
    x = c_new / c_max
    x0 = np.hypot(lab_src[idx, 1], lab_src[idx, 2]) / c_max
    t0 = np.clip(np.maximum(x0, knee), knee, 1.0).astype(np.float32)
    span = np.maximum(1.0 - t0, 1e-6)
    y = np.where(x > t0, t0 + span * (1.0 - np.exp(-np.maximum(x - t0, 0.0) / span)), x)
    s = (y / x).astype(np.float32)

    out = lab_new.copy()
    out[idx, 1] = a_n * s
    out[idx, 2] = b_n * s
    return out


def _lab_target(group) -> tuple[float, float]:
    """(a*, b*) của màu một nhóm — cùng đường cvtColor với `to_lab`, một pixel."""
    c = np.asarray(getattr(group, "color", None) or [0.5, 0.5, 0.5], np.float32).reshape(1, 1, 3)
    tgt = cv2.cvtColor(np.clip(c, 0.0, 1.0), cv2.COLOR_BGR2Lab)[0, 0]
    return (float(tgt[1]), float(tgt[2]))


def _mascara(bgr: np.ndarray, face: Face, p, t, mc: MaskCache) -> np.ndarray:
    """
    Mascara của MỘT mặt — chuyển tiếp thẳng vào `mascara.apply`.

    `matte_cache=mc._cache`: dict do MaskCache của chính (ảnh, mặt) này sở hữu — đúng khế
    ước hiệu năng của module (matte phụ thuộc ảnh + mặt, KHÔNG phụ thuộc slider; model
    1.3–2.2 s/mắt chỉ chạy MỘT lần, kéo slider chỉ còn blend). Module tự đặt khoá
    "makeup:lash:…" nằm gọn trong không gian tên memo của MaskCache, và tự ghi cả kết quả
    None để mắt hỏng không bị thử lại mỗi khung hình.
    """
    m = getattr(p, "mascara", None)
    if m is None:
        return bgr
    return mascara.apply(
        bgr, [face],
        amount_l=getattr(m, "amount_l", 0.0), amount_r=getattr(m, "amount_r", 0.0),
        lower_l=getattr(m, "lower_l", 0.0), lower_r=getattr(m, "lower_r", 0.0),
        color=getattr(m, "color", None) or (20 / 255, 22 / 255, 26 / 255),
        matte_cache=mc._cache, t=t)


def _lens(bgr: np.ndarray, face: Face, p, t, mc: MaskCache) -> np.ndarray:
    """
    Contact lens — shifts the iris hue, KEEPS the real iris texture, adds a limbal ring.

    GIỮ VÂN LÀ HỆ QUẢ CỦA KIẾN TRÚC, KHÔNG PHẢI MỘT BƯỚC RIÊNG: mọi sợi vân, mọi tia sáng
    trong mống mắt sống trong L*, và phép ở đây chỉ dịch a*/b*. Không có bước "trích vân rồi
    dán lại" nào cả — thứ đó mới là chỗ vân bị mất.

    HAI CỬA CHẶN THEO L*, và cả hai đều chống một lỗi NHÌN RA NGAY:
      · dưới `makeup_lens_dark`   = đồng tử và bóng mi. Ở đó chroma gốc gần 0 và tín hiệu màu
        là nhiễu; dịch a*/b* cho ra một con ngươi CÓ MÀU — mắt người đọc ra ngay là ảnh giả.
      · trên `makeup_lens_bright` = đốm bắt sáng (catchlight). Giữ L* KHÔNG cứu được nó: một
        đốm trắng bị dịch a*/b* thành đốm màu, mà catchlight là chi tiết người xem nhìn đầu
        tiên khi nhìn vào mắt.
    Cửa chặn đọc L* THÔ chứ không phải lớp low-frequency như son: đồng tử và catchlight là
    hai chi tiết SẮC, đưa qua low-pass là hai cửa chặn nhoè ra đúng chỗ chúng cần đứng.

    Hai mắt đi chung MỘT lượt roundtrip Lab: hai đĩa mống không giao nhau nên gộp trọng số
    bằng `maximum` là chính xác, và một lượt cvtColor rẻ hơn hai.

    `p` LÀ CẢ BỘ NHÓM (`MakeupGroups`), KHÔNG phải `LensParams` — cùng hợp đồng với `_mascara`
    ngay trên. Bản đầu nhận thẳng `LensParams` trong khi `_lens_amounts` lại đi tìm trường
    `.lens` bên trong nó, nên nó luôn đọc ra (0, 0) và CẢ TÍNH NĂNG câm: đo 01/08 ra đúng
    0.00/255 ở cả năm nấc slider trên sáu ảnh. Không một lỗi nào được ném ra — `getattr` với
    mặc định nuốt gọn. Đây là lý do hai hàm con của stage này phải nhận CÙNG một kiểu.
    """
    if p is None:
        return bgr
    lp = getattr(p, "lens", None)
    if lp is None:
        return bgr
    a_l, a_r = _lens_amounts(p)
    if max(a_l, a_r) <= 0.0:
        return bgr

    # Per-pixel weight = mask × the strength OF THAT EYE (left and right are separate).
    w = np.zeros(mc.shape, np.float32)
    ring = np.zeros(mc.shape, np.float32)
    lim = norm(getattr(lp, "limbal", 0.0))
    for side, amt in (("l", a_l), ("r", a_r)):
        if amt <= 0.0:
            continue
        w = np.maximum(w, iris_mask(mc, side) * amt)
        if lim > 0.0:
            ring = np.maximum(ring, iris_ring(mc, side) * amt)
    if float(w.max()) <= 1e-4:
        return bgr

    c = np.asarray(getattr(lp, "color", [0.5, 0.5, 0.5]), np.float32).reshape(1, 1, 3)
    tgt = cv2.cvtColor(np.clip(c, 0.0, 1.0), cv2.COLOR_BGR2Lab)[0, 0]
    a_t, b_t = float(tgt[1]), float(tgt[2])

    lab = to_lab(bgr)
    L, a, b = lab[:, :, 0], lab[:, :, 1], lab[:, :, 2]

    dark, dspan = _k(t, "makeup_lens_dark"), _k(t, "makeup_lens_dark_span")
    bright, bspan = _k(t, "makeup_lens_bright"), _k(t, "makeup_lens_bright_span")
    gate = _smoothstep(L, dark, dark + dspan) * (1.0 - _smoothstep(L, bright - bspan, bright))

    aw = w * gate * float(getattr(t, "makeup_max", 0.80))
    out_lab = lab.copy()
    out_lab[:, :, 1] = a + (a_t - a) * aw
    out_lab[:, :, 2] = b + (b_t - b) * aw
    if lim > 0.0:
        # Vành limbal ĐỘNG vào L* — nó là một cái BÓNG, không phải một sắc màu. Nhân `gate`
        # để vành không tô đen chồng lên đồng tử (vốn đã đen) và không dập catchlight nếu
        # đốm sáng rơi trúng mép mống.
        out_lab[:, :, 0] = L - ring * gate * (lim * _k(t, "makeup_lens_limbal_gain"))

    sel = (w * gate) > 1e-5
    conv = cv2.cvtColor(out_lab, cv2.COLOR_Lab2BGR)
    out = bgr.copy()
    out[sel] = np.clip(conv[sel], 0.0, 1.0)
    return out


def _lips(bgr: np.ndarray, face: Face, p, t, mc: MaskCache) -> np.ndarray:
    """
    Lipstick: Lab a*/b* blend + L* following the lipstick colour (low band) + light/shadow
    modulation + full/ombre + 4 finishes. "Keep L*" now means keeping TEXTURE (high band), not
    the mean lightness — see the "L* FOLLOWS THE LIPSTICK" block below, with measurements.

    Ghi lại NGUYÊN VẸN pixel ngoài giá đỡ mask (`out[sel] = ...` thay vì blend toàn ảnh):
    Lab→BGR roundtrip không bit-exact, nên blend cả ảnh là mọi pixel ngoài môi cũng nhích
    ±1e-4 — đủ phá gate "Δ ngoài hợp-vùng = 0" dù mắt không thấy gì.
    """
    amount = norm(getattr(p, "amount", 0.0))
    if amount <= 0:
        return bgr

    m_core = lip_mask(mc)
    if float(m_core.max()) <= 1e-4:
        return bgr
    # Mask vẽ = lõi + vành lan; LÕI vẫn là thứ dùng để đo thống kê L* (xem dưới) để mọi
    # con số nền không nhúc nhích theo slider `edge_soft`.
    m = lip_mask_soft(mc, getattr(p, "edge_soft", 0.0))

    # ── Trọng số per-pixel: mask × kiểu vùng (full/ombre) ────────────────────────────
    w = m
    if str(getattr(p, "style", "full")) == "ombre":
        # GHI CHÚ ĐỂ KHỎI TỰ TRÁCH SAU: ở style ombre, `edge_soft` gần như không có tác
        # dụng — trường ombre chuẩn hoá bằng d_lõi/(d_lõi + d_viền) nên nó bằng 1 khít tại
        # viền đa giác môi, tức trọng số (1−t)^gamma tắt về 0 đúng ở chỗ vành lan bắt đầu.
        # Đó KHÔNG phải lỗi: ombre là kiểu son đã tan sẵn về 0 ở mép, không còn gì để lan.
        s = norm(getattr(p, "spread", 50.0))
        gamma = (1.0 - s) * _k(t, "makeup_ombre_gamma_hi") + s * _k(t, "makeup_ombre_gamma_lo")
        w = w * np.power(np.clip(1.0 - lip_ombre_field(mc), 0.0, 1.0), np.float32(gamma))

    # "Natural" ceiling: slider 100 ⇒ alpha = makeup_max (a professional deep tint); the knob to
    # raise it lives in Control Center.
    alpha = amount * float(getattr(t, "makeup_max", 0.80))

    # ── Màu đích trong Lab — một pixel, cùng đường cvtColor với to_lab ───────────────
    c = np.asarray(getattr(p, "color", [0.5, 0.5, 0.5]), np.float32).reshape(1, 1, 3)
    tgt = cv2.cvtColor(np.clip(c, 0.0, 1.0), cv2.COLOR_BGR2Lab)[0, 0]
    a_t, b_t = float(tgt[1]), float(tgt[2])

    lab = to_lab(bgr)
    L, a, b = lab[:, :, 0], lab[:, :, 1], lab[:, :, 2]

    # ── Modulation by the original L* (anti-"sticker") — on the low band so lip texture stays out ──
    L_low = blur(L, px(face.ipd, _k(t, "makeup_shade_radius")))
    # Thống kê nền lấy trên LÕI, không lấy trên mask đã có vành lan: `ref`, `base` là mức
    # sáng CỦA MÔI, mà vành lan nằm trên DA — để da lọt vào phân vị là kéo trung vị lệch
    # theo đúng một slider (`edge_soft`) lẽ ra chỉ đụng hình học biên.
    core = m_core > 0.5
    ref = float(np.median(L_low[core])) if core.any() else float(np.median(L_low[m > 1e-4]))
    shade = np.clip(1.0 + _k(t, "makeup_shade_gain") * (ref - L_low) / 100.0,
                    _k(t, "makeup_shade_lo"), _k(t, "makeup_shade_hi")).astype(np.float32)

    finish = str(getattr(p, "finish", "tint"))
    sat = _k(t, "makeup_velvet_sat") if finish == "velvet" else 1.0

    # ── Shift a*/b* towards the lipstick colour ──────────────────────────────────────────
    # Đích per-pixel = màu son × shade × sat: vùng bóng kéo về bản TRẦM hơn của cùng màu,
    # vùng sáng về bản nhạt — không phải đổi alpha, nên độ phủ vẫn đều mà màu vẫn bám khối.
    aw = alpha * w
    out_lab = lab.copy()
    out_lab[:, :, 1] = a + (a_t * sat * shade - a) * aw
    out_lab[:, :, 2] = b + (b_t * sat * shade - b) * aw

    # ── L* FOLLOWS THE LIPSTICK — GPUPixel's MULTIPLY, ported in the low band only ──
    # `face_makeup_filter.cc` (Apache-2.0): lips = multiply(image, colour), then lerp by intensity.
    # Multiply is "pigment absorbs light": the deeper the shade, the darker the lips; light shades
    # (peach) barely change lightness. The old path KEPT L* unchanged, so brick red (L* 41) at
    # amount 100 gave lips at L* 55 with brick-red a*/b* — the eye reads CORAL ORANGE, not the
    # swatch colour (ΔE to swatch 16–17). But whole-block multiply kills lip texture (gradient
    # correlation 0.50–0.80, 75–90 % high frequency left) — exactly what gate 4 forbids.
    # So only the LOW-FREQUENCY part of multiply is used: ΔL = blur(L*(image × colour)) − blur(L*),
    # with the same radius as `shade` so lip texture (high frequency) stays out; multiplied by
    # `follow · aw` so it fades with the lipstick edge. @900 px, 3 photos, amount 100, follow 0.5:
    # ΔE to swatch 16.1–17.4 → 10.4–11.6; core median L* drops 9.7–11.4; gradient correlation in
    # the ≥ 2 px shrunk core 0.998 → 0.980–0.999, high-frequency amplitude kept 97–100 %; peach
    # (#EF9E8A) darkens only 3.4–4.6 L* — light shades do not darken. `follow` = 0 is exactly the
    # old L*-preserving path (for A/B in Control Center). Gates: `test_makeup_gates` gate 4 (shrunk
    # core) · `test_makeup_port` 7 checks.
    L_base = L
    follow = _kn(t, "makeup_lum_follow", 0.5)
    if follow > 0.0:
        L_mult = to_lab(np.clip(bgr * c, 0.0, 1.0))[:, :, 0]
        # Trung bình CÓ TRỌNG SỐ theo mask lõi — blur(m·ΔL)/blur(m) — chứ không blur trơn:
        # blur trơn kéo răng và da lân cận vào trung bình, nên sát viền răng ΔL dốc hẳn (răng
        # sáng × màu = tối nhiều) và gate 4 đọc ra một gradient GIẢ (demo_train_15: 0.978).
        # Có trọng số thì chỉ môi góp vào ΔL; vành lan `edge_soft` ngoài lõi nhận ΔL của môi
        # kề nó, không phải của da.
        r_lf = px(face.ipd, _LUM_FOLLOW_RADIUS)
        num = blur((L_mult - L) * m_core, r_lf)
        den = blur(m_core, r_lf)
        dL = np.where(den > 1e-3, num / np.maximum(den, 1e-3), 0.0).astype(np.float32)
        L_base = (L + dL * (np.float32(follow) * aw)).astype(np.float32)
        out_lab[:, :, 0] = L_base

    # ── Finishes touch L* in a CONTROLLED way ─────────────────────────────────────────────
    if finish in ("matte", "velvet"):
        # Hạ phần VƯỢT mức nền môi của lớp low-freq — highlight xẹp, vân môi (tần cao)
        # còn nguyên biên độ; trần mềm để đốm gloss gắt không bị san thành mảng phẳng.
        k_m = _k(t, "makeup_matte_strength")
        if finish == "velvet":
            k_m *= _k(t, "makeup_velvet_scale")
        base = float(np.percentile(L_low[core], _k(t, "makeup_matte_pct"))) if core.any() \
            else ref
        excess = _soft_cap(L_low - base, _k(t, "makeup_matte_cap"))
        # Nhân `w` chứ không phải `m`: son ở đâu thì finish ở đó — ombre tan màu tới đâu
        # thì độ lì cũng tan tới đó, không có chuyện viền môi hết son mà vẫn lì.
        out_lab[:, :, 0] = L_base - excess * (k_m * alpha) * w
    elif finish == "gloss":
        # Shine map kiểu skintone: đốm bóng mọc từ chính vùng ĐANG bắt sáng của môi —
        # nâng thêm phần trên của dải sáng, không vẽ specular giả lên vùng tối.
        g = norm(getattr(p, "gloss", 50.0))
        if g > 0 and core.any():
            base = float(np.percentile(L_low[core], _k(t, "makeup_matte_pct")))
            w_shine = _smoothstep(L_low, base, base + _k(t, "makeup_gloss_span"))
            out_lab[:, :, 0] = L_base + w_shine * (_k(t, "makeup_gloss_gain") * g * alpha) * w
    # tint: thuần a*/b*, không đụng L*.

    # ── Ghi lại CHỈ trong giá đỡ mask — ngoài môi giữ nguyên từng bit ────────────────
    sel = m > 1e-5

    # ── GIỚI HẠN GAM (MK-01) — co chroma, giữ L* và sắc độ; xem `_gamut_limit` ──
    # Đứng SAU mọi finish (matte hạ L*, gloss nâng L* đều đổi C_max) và TRƯỚC Lab2BGR — chỗ duy
    # nhất mà màu «đòi» và màu «có» còn tách được. Núm 0 = đường cũ từng bit (kẹp từng kênh), để
    # Boss so A/B ở Control Center — cùng tiền lệ `makeup_lum_follow` = 0.
    knee = _kn(t, "makeup_gamut_knee", 0.85)
    if knee > 0.0 and sel.any():
        # Trong HỘP BAO của giá đỡ, không lọc boolean trên cả khung: ở 45 MP hai lượt `[sel]` trên
        # mảng H×W×3 tốn ~120 ms chỉ để bỏ qua 99 % pixel (đo 18/09, 8192×5464). `ol` là VIEW ⇒
        # ghi vào nó là ghi vào `out_lab`.
        ys = np.flatnonzero(sel.any(axis=1))
        xs = np.flatnonzero(sel.any(axis=0))
        gbox = (slice(int(ys[0]), int(ys[-1]) + 1), slice(int(xs[0]), int(xs[-1]) + 1))
        ol, sb = out_lab[gbox], sel[gbox]
        lim = _gamut_limit(ol[sb], lab[gbox][sb], knee)
        if lim is not None:
            ol[sb] = lim

    conv = cv2.cvtColor(out_lab, cv2.COLOR_Lab2BGR)
    out = bgr.copy()
    out[sel] = np.clip(conv[sel], 0.0, 1.0)
    return out


def _teeth(bgr: np.ndarray, face: Face, p, t, mc: MaskCache) -> np.ndarray:
    """
    Làm trắng răng TỰ NHIÊN (MK-02, 18/09) — hai thanh: giảm ố vàng (`whiten`) · nâng sáng (`brighten`).

    `p` là CẢ BỘ NHÓM (`MakeupGroups`) — cùng hợp đồng với `_lens`/`_mascara` (bài học «lens câm»:
    hàm con nhận nhầm kiểu thì `getattr` mặc định nuốt gọn và thanh trượt câm không một lỗi).

    CIELAB, cùng không gian với `_lips`:
      · Ố VÀNG là CHROMA, không phải độ sáng: b' = b − w·k_b·(b − sàn)⁺, a' co theo một phần nhỏ.
        L* KHÔNG đổi ⇒ khối răng, kẽ răng, bóng giữa hai răng còn nguyên từng bit của L*. Sàn b* > 0
        ⇒ 100 cũng không ra răng xanh/xám «sứ vệ sinh». Mắc cài kim loại gần trung tính (b*≈0) nên
        phép này gần như không đụng tới chúng.
      · NÂNG SÁNG là CỘNG L* có trần mềm theo khoảng trống còn lại (99 − L*). Cộng chứ không nhân
        ⇒ tương phản cục bộ (kẽ răng) giữ nguyên biên độ; trần mềm ⇒ đốm bắt sáng không cháy.
    Trần `makeup_teeth_b_max` / `makeup_teeth_l_max` là núm engine: «tự nhiên» là một giới hạn của
    app, không phải khẩu vị từng ảnh. Ghi lại CHỈ trong giá đỡ mặt nạ (Lab roundtrip không bit-exact).
    """
    if p is None:
        return bgr
    k_w, k_l = _teeth_amounts(p)
    if max(k_w, k_l) <= 0.0:
        return bgr
    m = teeth_mask(mc)
    sel = m > 1e-5
    if not sel.any():
        return bgr

    ys, xs = np.nonzero(sel)
    box = (slice(int(ys.min()), int(ys.max()) + 1), slice(int(xs.min()), int(xs.max()) + 1))
    w = m[box]
    lab = to_lab(bgr[box])
    L, a, b = lab[:, :, 0], lab[:, :, 1], lab[:, :, 2]
    out_lab = lab.copy()
    if k_w > 0.0:
        kb = k_w * float(np.clip(_kn(t, "makeup_teeth_b_max", 0.65), 0.0, 1.0))
        out_lab[:, :, 2] = b - w * kb * np.maximum(b - _TEETH_B_FLOOR, 0.0)
        out_lab[:, :, 1] = a - w * (kb * _TEETH_A_SHARE) * np.maximum(a, 0.0)
    if k_l > 0.0:
        # Trần mềm THEO KHOẢNG TRỐNG CÒN LẠI của từng pixel: ΔL = H·(1 − e^(−lift/H)), H = 99 − L*.
        # Bản đầu lăn-tắt bằng smoothstep(L*, 80, 94): đo 18/09 trên demo_train_27 năng lượng gradient
        # L* trong răng tụt còn 0.75 (tương quan 0.92) — dải 14 L* ấy chính là KHỐI của răng sáng, và
        # smoothstep ép phẳng nó. Dạng mũ thì ở L* 60 độ dốc chỉ đổi 1.8 %, tới L* 89 mới 19 %.
        lift = w * (k_l * _kn(t, "makeup_teeth_l_max", 8.0))
        head = np.maximum(_TEETH_L_TOP - L, 1e-3)
        out_lab[:, :, 0] = L + head * (1.0 - np.exp(-lift / head))

    conv = cv2.cvtColor(out_lab, cv2.COLOR_Lab2BGR)
    out = bgr.copy()
    sub = out[box]
    sb = sel[box]
    sub[sb] = np.clip(conv[sb], 0.0, 1.0)
    return out


#: SÀN MỘT CHIỀU của b* trong lòng trắng: phép khử ố chỉ được KÉO b* XUỐNG tới đây, không bao
#: giờ xuống qua, và không bao giờ đẩy b* LÊN. Lòng trắng THẬT không trắng D65 — đo trên tám ảnh
#: chứng b* trung vị 3–11 — nên kéo về 0 là một đôi mắt bằng sứ. Và vì nó MỘT CHIỀU, chỗ lòng
#: trắng vốn đã ngả xanh trong bóng mí (demo_train_1: b* phân vị 1 = −9.7 TRƯỚC khi làm gì) không
#: bị nhuộm vàng ngược lên cho «đủ sàn» — sàn là trần dưới của một phép TRỪ, không phải một đích.
_SCLERA_B_FLOOR = 2.0
#: Phần a* dư được co theo cùng nhịp với b*. Nhỏ hơn răng (0.35) vì a* của lòng trắng mang MẠCH
#: MÁU — co mạnh là xoá mạch máu, tức bước sang «vein removal», thứ KHÔNG thuộc công cụ này.
_SCLERA_A_SHARE = 0.25
#: Nâng sáng tiệm cận về đây. Thấp hơn răng (99.0): lòng trắng chạm 99 là hai quả trứng luộc.
_EYE_L_TOP = 96.0


def _reduction_mask(mc: MaskCache, t, index: int) -> np.ndarray:
    """Lazy existing region mask: a lip-only edit never starts skin/hair segmentation."""
    if index == 0:
        return lip_mask(mc)
    side = "l" if index in (1, 3) else "r"
    if index < 3:
        return blush_field(mc, side, _kn(t, "makeup_blush_rise", 0.20),
                           _kn(t, "makeup_blush_spread", 0.60), _kn(t, "makeup_blush_spread_u", 0.70)) * mc.skin * mc.protect
    return lid_mask(mc, side, _kn(t, "makeup_lid_reach", 0.22),
                    _kn(t, "makeup_lid_wing", 0.55), _kn(t, "makeup_lid_feather", 0.030))


def _reduce_source_colour(bgr: np.ndarray, face: Face, p, t, mc: MaskCache) -> np.ndarray:
    """Manual chroma attenuation, NOT inferred makeup removal or bare-skin recovery.

    Preserve Lab luminance and existing detail. Lip chroma reduces at most 25%; cheek/lid
    chroma moves at most 35% towards other visible facial skin. Every move capped at 6 Lab
    chroma units. Controls are opt-in, per face, executed before newly applied makeup.
    """
    amounts = _reduction_amounts(p)
    if max(amounts) <= 0:
        return bgr
    regions = {i: _reduction_mask(mc, t, i) for i, amount in enumerate(amounts) if amount > 0}
    active = np.maximum.reduce([mask * amounts[i] for i, mask in regions.items()])
    sel = active > 1e-5
    if not sel.any():
        return bgr
    ys, xs = np.nonzero(sel)
    box = (slice(int(ys.min()), int(ys.max()) + 1), slice(int(xs.min()), int(xs.max()) + 1))
    lab = to_lab(bgr[box])
    original_lab = lab.copy()
    delta = np.zeros((*lab.shape[:2], 2), np.float32)
    skin_colour = None
    if max(amounts[1:]) > 0:
        excluded = np.maximum.reduce(list(regions.values()))
        skin_sel = (mc.skin * mc.protect > 0.7) & (excluded < 0.01)
        if int(skin_sel.sum()) >= 32:
            # Convert only selected pixels, not another full-resolution frame.
            skin_colour = np.median(to_lab(bgr[skin_sel].reshape(-1, 1, 3))[:, 0, 1:], axis=0)
    for i, mask in regions.items():
        amount = amounts[i]
        if i > 0 and skin_colour is None:
            continue
        shift = (-lab[..., 1:] * 0.25 if i == 0 else (skin_colour - lab[..., 1:]) * 0.35)
        size = np.linalg.norm(shift, axis=2, keepdims=True)
        # Reserve half a Lab unit for inverse-conversion quantization near gamut limits.
        shift *= np.minimum(1.0, 5.5 / np.maximum(size, 1e-6))
        delta += shift * (mask[box] * amount)[..., None]
    if not np.any(delta):
        return bgr
    lab[..., 1:] += delta
    # Subtract the neutral Lab round-trip: OpenCV's LUT has a small conversion bias that
    # must not become a brightness change, especially at the feathered mask edge.
    converted = np.clip(bgr[box] + cv2.cvtColor(lab, cv2.COLOR_Lab2BGR)
                        - cv2.cvtColor(original_lab, cv2.COLOR_Lab2BGR), 0.0, 1.0)
    out = bgr.copy()
    changed = (np.linalg.norm(delta, axis=2) > 1e-6) & sel[box]
    out[box][changed] = converted[changed]
    return out


def _catchlight_shape(x: np.ndarray, y: np.ndarray, style: str) -> np.ndarray:
    """Six procedural studio reflections in iris-radius units; no external image/model."""
    u, v = x + 0.30, y + 0.30
    if style == "softbox":
        return np.exp(-((u / 0.20) ** 4 + (v / 0.24) ** 4) * 1.5)
    if style == "window":
        rect = np.exp(-((u / 0.23) ** 6 + (v / 0.25) ** 6) * 1.5)
        return rect * _smoothstep(np.abs(u), 0.018, 0.045) * _smoothstep(np.abs(v), 0.018, 0.045)
    if style == "ring":
        return np.exp(-((np.hypot(u, v) - 0.15) / 0.045) ** 2)
    if style == "strip":
        return np.exp(-((u / 0.055) ** 4 + (v / 0.29) ** 4) * 1.5)
    first = np.exp(-(u * u + v * v) / (2.0 * 0.115 ** 2))
    if style == "double":
        return np.maximum(first, 0.65 * np.exp(-((x - 0.28) ** 2 + (y + 0.18) ** 2) / (2.0 * 0.07 ** 2)))
    return first


def _iris_tools(bgr: np.ndarray, face: Face, p, t, mc: MaskCache) -> np.ndarray:
    """Opt-in per-eye corrections. All image filtering is bounded to each iris ROI.

    Red-eye only reduces red-dominant pupil pixels, preserving neutral highlights. Iris Detail
    boosts existing luminance texture, not hallucinated iris anatomy. Reflections are an explicit
    artistic addition. No detectable sclera, tiny iris, or hair occlusion means no painting.
    The source-keyed masks are shared with preview/export and never include skin or eyelashes.
    """
    if not _iris_tools_touched(p):
        return bgr
    m = p.eye
    out = bgr
    for side in ("l", "r"):
        red, detail, light = (norm(getattr(m, f"{key}_{side}", 0.0))
                              for key in ("red_eye", "iris_detail", "catchlight"))
        if max(red, detail, light) <= 0:
            continue
        if float(sclera_mask(mc, side).sum()) < float(face.ipd) ** 2 * _kn(t, "makeup_eye_min_area", 0.0015):
            continue
        c, radius = iris_geom(face, side)
        if not np.isfinite(radius) or radius < 2.0:
            continue
        h, w = mc.shape
        pad = int(np.ceil(radius * 1.15)) + 2
        x0, x1 = max(0, int(c[0]) - pad), min(w, int(c[0]) + pad + 1)
        y0, y1 = max(0, int(c[1]) - pad), min(h, int(c[1]) + pad + 1)
        if x1 <= x0 or y1 <= y0:
            continue
        box = (slice(y0, y1), slice(x0, x1))
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        x, y = (xx - c[0]) / radius, (yy - c[1]) / radius
        rr = np.hypot(x, y)
        support = iris_mask(mc, side)[box] * (1.0 - _smoothstep(rr, 0.85, 1.0))
        occ = _eye_occluder(mc)
        if occ is not None:
            support = support * occ[box]
        if not np.any(support > 1e-5):
            continue
        src = out[box]
        dst = src.copy()
        if red > 0:
            b, g, r = src[..., 0], src[..., 1], src[..., 2]
            neutral = np.maximum(b, g)
            excess = r - neutral
            confidence = _smoothstep(excess, 0.08, 0.25) * _smoothstep(r / np.maximum(neutral, 0.02), 1.4, 2.0)
            weight = support * (1.0 - _smoothstep(rr, 0.50, 0.75)) * confidence * red
            dst[..., 2] = r - weight * np.maximum(r - (b + g) * 0.5, 0.0)
        if detail > 0:
            luma = dst @ np.asarray([0.114, 0.587, 0.299], np.float32)
            smooth = cv2.GaussianBlur(luma, (0, 0), max(0.5, radius * 0.10))
            # Do not sharpen the pupil or the bright existing specular reflection.
            weight = support * _smoothstep(rr, 0.32, 0.48) * (1.0 - _smoothstep(luma, 0.72, 0.92))
            delta = np.clip((luma - smooth) * 0.8, -0.035, 0.035) * weight * detail
            dst += delta[..., None]
        if light > 0:
            reflection = _catchlight_shape(x, y, getattr(m, "catchlight_style", "round"))
            alpha = np.clip(reflection * support * light * 0.75, 0.0, 0.75)
            dst += np.maximum(0.96 - dst, 0.0) * alpha[..., None]
        if out is bgr:
            out = bgr.copy()
        selected = support > 1e-5
        out[box][selected] = np.clip(dst[selected], 0.0, 1.0)
    return out


def _eye_enhance(bgr: np.ndarray, face: Face, p, t, mc: MaskCache) -> np.ndarray:
    """
    MẮT (MK-03) — hai công cụ P1, mỗi cái MỘT THANH MỖI BÊN:

        «Làm sáng lòng trắng» `white_l/_r`   giá đỡ = `sclera_mask`     chroma ↓ + L* ↑ rất nhẹ
        «Độ sáng mắt»         `bright_l/_r`  giá đỡ = `eye_open_mask`   L* ↑ (cả mống)

    `p` là CẢ BỘ NHÓM (`MakeupGroups`) — cùng hợp đồng với `_teeth`/`_lens`.

    =========================================================================================
    «DỄ QUÁ TAY → GIỚI HẠN BIÊN ĐỘ CHẶT»
    =========================================================================================
    Lòng trắng bị tẩy là dấu hiệu số một của ảnh sửa hỏng, vì mắt người có một mốc so sánh
    tuyệt đối cho nó: lòng trắng KHÔNG BAO GIỜ sáng hơn vùng sáng nhất của da mặt trong cùng
    ánh sáng. Nên ba tầng kiềm chế, tất cả là núm ENGINE chứ không phải khẩu vị từng ảnh:

      · `makeup_eye_white_chroma` (0.50) — phần chroma dư được lấy đi ở thanh 100, có SÀN b*
        `_SCLERA_B_FLOOR` nên lòng trắng giữ sắc ngà thật; a* chỉ co `_SCLERA_A_SHARE` vì a*
        ở đây là MẠCH MÁU, và xoá mạch máu là một công cụ khác (không thuộc MK-03);
      · `makeup_eye_white_l` (3.5 L*) — trần nâng sáng CỦA RIÊNG lòng trắng, bằng non một
        nửa trần của răng (8.0): răng có thể trắng bóng, lòng trắng thì không;
      · `makeup_eye_bright_l` (6.0 L*) — trần của thanh «Độ sáng mắt».
    Cả hai đường nâng sáng dùng CÙNG dạng trần mềm theo khoảng trống còn lại như răng
    (ΔL = H·(1 − e^(−lift/H)), H = `_EYE_L_TOP` − L*) — cộng chứ không nhân, nên vân mống,
    mạch máu và bóng mi trên lòng trắng giữ nguyên biên độ tương phản.

    CỬA DIỆN TÍCH `makeup_eye_min_area`: lòng trắng lộ ra ít hơn ngần ấy IPD² thì KHÔNG làm gì
    — mắt nhắm, mắt bị tóc/kính che, mặt quá nhỏ đều rơi vào đó, và nâng sáng vài chục pixel
    nhiễu ở khe mi là làm sáng ĐÚNG cái khe mi. Cùng hình dạng cửa với `makeup_teeth_min_area`.

    HAI BÊN ĐỘC LẬP HOÀN TOÀN: mỗi bên có giá đỡ riêng và được cộng vào cùng một trường trọng
    số, nên kéo một bên thì bên kia Δ = 0 tuyệt đối (mắt trái/phải không giao nhau).
    """
    if p is None:
        return bgr
    w_l, w_r, b_l, b_r = _eye_amounts(p)
    if max(w_l, w_r, b_l, b_r) <= 0.0:
        return bgr

    ipd2 = float(face.ipd) ** 2
    min_area = float(_kn(t, "makeup_eye_min_area", 0.0015))
    w_white = np.zeros(mc.shape, np.float32)
    w_bright = np.zeros(mc.shape, np.float32)
    for side, kw, kb in (("l", w_l, b_l), ("r", w_r, b_r)):
        if max(kw, kb) <= 0.0:
            continue
        sc = sclera_mask(mc, side)
        # Cửa diện tích đo trên CHÍNH lòng trắng, kể cả khi chỉ thanh «Độ sáng mắt» được kéo:
        # lòng trắng biến mất là bằng chứng mắt nhắm/bị che, và lúc đó nâng sáng cả khe mắt
        # (gồm mống) cũng sai y như nhau.
        if float(sc.sum()) / ipd2 < min_area:
            continue
        if kw > 0.0:
            w_white = np.maximum(w_white, sc * np.float32(kw))
        if kb > 0.0:
            w_bright = np.maximum(w_bright, eye_open_mask(mc, side) * np.float32(kb))

    sel = (w_white > 1e-5) | (w_bright > 1e-5)
    if not sel.any():
        return bgr

    ys, xs = np.nonzero(sel)
    box = (slice(int(ys.min()), int(ys.max()) + 1), slice(int(xs.min()), int(xs.max()) + 1))
    ww, wb = w_white[box], w_bright[box]
    lab = to_lab(bgr[box])
    L, a, b = lab[:, :, 0], lab[:, :, 1], lab[:, :, 2]
    out_lab = lab.copy()

    k_c = float(np.clip(_kn(t, "makeup_eye_white_chroma", 0.50), 0.0, 1.0))
    out_lab[:, :, 2] = b - ww * k_c * np.maximum(b - _SCLERA_B_FLOOR, 0.0)
    out_lab[:, :, 1] = a - ww * (k_c * _SCLERA_A_SHARE) * np.maximum(a, 0.0)

    lift = (ww * _kn(t, "makeup_eye_white_l", 3.5)
            + wb * _kn(t, "makeup_eye_bright_l", 6.0))
    head = np.maximum(_EYE_L_TOP - L, 1e-3)
    out_lab[:, :, 0] = L + head * (1.0 - np.exp(-lift / head))

    conv = cv2.cvtColor(out_lab, cv2.COLOR_Lab2BGR)
    out = bgr.copy()
    sub, sb = out[box], sel[box]
    sub[sb] = np.clip(conv[sb], 0.0, 1.0)
    return out


# =================================================================================================
# LIP TEXTURE / FLAKE REDUCTION — `blemish.lip_flakes`, RETOUCH tab (a Boss order)
# =================================================================================================
#
# VÌ SAO THUẬT TOÁN NẰM Ở ĐÂY MÀ THAM SỐ NẰM Ở `BlemishParams`: mask môi — cùng với cả hai
# tầng chống răng của nó — sống trong file này và không có bản thứ hai. Dựng lại một mask môi
# trong `blemish.py` là dựng hai nguồn sự thật cho cùng một vùng, và ngày mask này đổi thì chỉ
# một trong hai đổi theo. Tham số thì ở đúng chỗ Đại ca chỉ: tab Retouch.
#
# ------------------------------------------------------------------------------------------------
# TOP-HAT, KHÔNG PHẢI BLUR — VÀ ĐÓ LÀ ĐIỀU KIỆN ĐỂ GATE 4 CÒN SỐNG
# ------------------------------------------------------------------------------------------------
# Cách rẻ tiền là làm mờ vùng môi. Nó xoá vảy, và xoá luôn vân môi — tức phá thẳng gate 4
# ("vân môi phải sống sau son"), biến đôi môi thành nhựa. Top-hat trắng thì chỉ lấy ra thứ
# SÁNG HƠN lân cận VÀ HẸP HƠN kernel: đúng định nghĩa hình thái học của một mảnh vảy khô.
# Khối sáng-tối của môi (rộng gấp nhiều lần) và đốm gloss (rộng hơn nữa) không lọt vào phép
# trừ, nên chúng đi qua nguyên vẹn.
#
# HAI CHIỀU, HAI HỆ SỐ KHÁC NHAU — có lý do, không phải cho cân đối:
#   vảy khô  = cấu trúc SÁNG hẹp  → hạ xuống, hệ số 1
#   rãnh môi = cấu trúc TỐI hẹp   → nâng lên, hệ số `makeup_flake_crack` = 0.45
# Vảy là khuyết điểm; rãnh môi là VÂN MÔI, tức là chính thứ làm đôi môi ra chất môi. Xoá cả
# hai với cùng một tay là đổi một khuyết điểm lấy một khuyết điểm khác, chỉ khác tên.
#
# `_soft_cap` trên cả hai chiều: không có trần thì một mảnh vảy cháy sáng bị kéo xuống cả
# chục L* và để lại một CHẤM TỐI ngay chỗ vừa có chấm sáng.


def lip_flakes(bgr: np.ndarray, face: Face, amount, t, mc: MaskCache) -> np.ndarray:
    """
    Giảm vảy/vân môi khô. `amount` 0..100 — 0 ⇒ trả ĐÚNG mảng vào, không copy.

    Runs BEFORE lipstick (lip care comes before colour, as in a real makeup routine): its
    pipeline position is the `blemish` step, not the `makeup` step.

    Dùng mask son LÕI (`lip_mask`) chứ không phải bản có vành lan: vảy nằm TRÊN môi, còn
    vành lan `edge_soft` nằm trên da quanh môi — kéo top-hat ra tới đó là bắt đầu san phẳng
    lỗ chân lông của vùng quanh miệng, việc của freqsep chứ không phải của thanh này.
    """
    a = norm(amount)
    if a <= 0.0:
        return bgr
    m = lip_mask(mc)
    if float(m.max()) <= 1e-4:
        return bgr

    lab = to_lab(bgr)
    L = lab[:, :, 0]
    # `minimum=3`: kernel 1×1 làm top-hat trả về 0 tuyệt đối — thanh trượt câm ở ảnh nhỏ.
    k = px(float(face.ipd), _k(t, "makeup_flake_scale"), minimum=3)
    el = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    cap = _k(t, "makeup_flake_cap")
    # Evoto xử lý nhẹ hơn app cũ ở nấc 100 và nấc 50 chỉ đạt khoảng 45% lực tối đa.
    g = (a ** 1.15) * _k(t, "makeup_flake_max") * 0.70

    bright = _soft_cap(cv2.morphologyEx(L, cv2.MORPH_TOPHAT, el), cap)
    dark = _soft_cap(cv2.morphologyEx(L, cv2.MORPH_BLACKHAT, el), cap)
    delta = bright * g - dark * (g * _k(t, "makeup_flake_crack"))

    out_lab = lab.copy()
    out_lab[:, :, 0] = L - delta * m
    sel = m > 1e-5
    conv = cv2.cvtColor(out_lab, cv2.COLOR_Lab2BGR)
    out = bgr.copy()
    out[sel] = np.clip(conv[sel], 0.0, 1.0)
    return out


# =================================================================================================
# HAIR COLOUR — RUNS ON THE FULL FRAME, OUTSIDE THE FACE LOOP
# =================================================================================================
#
# ------------------------------------------------------------------------------------------------
# VÌ SAO KHÔNG ĐI CHUNG ĐƯỜNG VỚI SON — SỐ ĐO, KHÔNG PHẢI SỞ THÍCH
# ------------------------------------------------------------------------------------------------
# Stage makeup chạy trên MẢNH CẮT quanh khuôn mặt (`fs_crop_pad` = 0.55 IPD quanh bbox
# landmark). Đo 01/08 trên 8 ảnh "Demo" / "Ảnh Raw demo" @900px — phần KHỐI LƯỢNG mask tóc nằm trong
# mảnh cắt đó:
#
#       demo_train_25   27.9%      demo_train_34   51.0%      demo_train_1    56.6%
#       demo_train_11   41.1%      demo_train_27   55.9%      demo_train_26   61.9%
#       demo_train_19   43.3%      BCPP_…_L3_8     64.9%
#
# Nhuộm trong mảnh cắt là nhuộm 28–65% mái tóc và để lại một CẠNH CHỮ NHẬT sắc giữa đầu người
# ta. Đó đúng là "chức năng nhìn ra ngay là hỏng". Nên nhóm này có đường riêng: một hàm chạy
# trên khung đầy đủ, cùng chỗ nhánh tóc-bay-trên-nền của `strayhair` đã phải đi.
#
# ------------------------------------------------------------------------------------------------
# CHẤT LƯỢNG MASK TÓC — ĐÃ ĐO, VÀ NÓ ĐỦ DÙNG CHO VIỆC NHUỘM
# ------------------------------------------------------------------------------------------------
# Nghi ngờ ban đầu là "mask tóc bệt biên". Đo trên cùng 8 ảnh @900px, sau `matting.refine`:
#
#   mức bám cạnh thật Σ|∇α|·|∇I|/Σ|∇α|    thô 0.556–0.703  →  sau refine 0.791–0.971
#   rơi lên lớp DA của faceparse (α≥0.5)   0.00–0.05% số pixel lõi
#   bề rộng dải chuyển (0.05<α<0.95)       0.028–0.041 IPD   (feather môi là 0.012)
#   alpha ở vùng cách người ≥0.15 IPD      trung bình 0.0166, lớn nhất 0.0200
#
# Kết luận có căn cứ: biên KHÔNG bệt (guided filter kéo nó bám cạnh thật, +38–42%), và mask
# gần như không leo lên da mặt. Thứ DUY NHẤT phải chữa là cái NỀN alpha ~0.017 mà segmenter
# rải khắp khung — không trừ đi thì nhuộm mạnh ám màu cả tấm phông. `makeup_hair_floor` = 0.030
# trừ nó với lề gần gấp đôi ca xấu nhất, rồi CHUẨN HOÁ LẠI để sợi thật (α 0.2–1.0) không bị
# ăn mất một phần đều.
#
# ------------------------------------------------------------------------------------------------
# GIỚI HẠN THẬT CỦA "GIỮ L*" — PHẢI NÓI RA
# ------------------------------------------------------------------------------------------------
# Hair colour is decided as a Lab blend that KEEPS L*, which is what keeps strands looking like
# strands. The unavoidable consequence: black hair (L* ~12–25) can change HUE but not LIGHTNESS, so
# "platinum blonde" on black hair is out of reach for this operation — it needs a bleaching step
# (raising L*) that has not been requested. Brown/red/chestnut on black hair works correctly.


def hair_alpha(bgr: np.ndarray, ipd: float, t, cache: dict | None = None) -> np.ndarray | None:
    """
    Alpha TÓC 0..1 ở đúng khổ `bgr`, hoặc None nếu segmenter không dùng được.

    `cache` là dict memo của MỘT TẤM ẢNH (`MaskCache._cache` của khung đầy đủ, hay dict riêng
    của `Session`). HỢP ĐỒNG BẮT BUỘC: nó phải gắn với ảnh, không phải với lượt render — đây
    là phần ĐẮT (segmenter 138 ms + guided filter) và nó KHÔNG phụ thuộc một thanh trượt nào.
    Đưa một dict mới mỗi khung là trả 138 ms cho mỗi nấc kéo thanh nhuộm.

    KHÔNG NÉM LỖI: thiếu model, ảnh lạ, mediapipe đổi API — tất cả ra None và người gọi trả
    ảnh nguyên vẹn. Một máy chưa bootstrap đủ model không được phép làm hỏng cả lô.
    """
    key = "makeup:hair_alpha"
    if cache is not None and key in cache:
        return cache[key]

    out: np.ndarray | None = None
    try:
        from . import matting, segment

        fl = segment.segment(bgr)
        if fl is not None:
            h, w = bgr.shape[:2]
            raw = cv2.resize(np.asarray(fl.hair, np.float32), (w, h),
                             interpolation=cv2.INTER_LINEAR)
            a = matting.refine(raw, bgr, ipd=float(ipd))
            floor = _k(t, "makeup_hair_floor")
            # Trừ NỀN rồi chuẩn hoá lại — không phải chỉ ngưỡng. Ngưỡng trần trụi cắt phẳng
            # mọi sợi mảnh có alpha quanh sàn; chia lại cho (1 − floor) trả phần còn lại về
            # đúng thang 0..1 nên sợi thật giữ gần trọn biên độ.
            a = np.clip((a - floor) / max(1.0 - floor, 1e-6), 0.0, 1.0)
            out = feather(a, px(float(ipd), _k(t, "makeup_hair_feather")))
    except Exception:
        out = None

    if cache is not None:
        cache[key] = out       # ghi cả None: máy thiếu model không thử lại mỗi khung
    return out


def hair_share(shape: tuple[int, int], faces, index: int | None) -> np.ndarray | None:
    """
    Phần mái tóc THUỘC VỀ khuôn mặt `index` — None nghĩa là "cả mái" (một mặt, hoặc bộ phẳng).

    Segmenter selfie trả MỘT mặt phẳng tóc cho cả ảnh, không tách được từng người. Với ảnh
    nhiều mặt mà Đại ca nhuộm riêng từng người (G2), phải tự chia — và phép chia rẻ nhất mà
    vẫn đúng cho bố cục studio thường gặp (hai người đứng cạnh nhau) là VÙNG ẢNH HƯỞNG: mỗi
    pixel thuộc về khuôn mặt gần nhất.

    NÓI THẲNG GIỚI HẠN: hai người ÁP SÁT đầu vào nhau thì đường chia cắt ngang chỗ hai mái
    tóc chạm nhau, và nó chia theo khoảng cách chứ không theo sợi tóc thật. Muốn đúng tới sợi
    thì cần model tách theo CÁ THỂ, mà bộ model hiện có không có. Ảnh MỘT mặt — tức gần hết
    ảnh chân dung studio — không đi qua nhánh này một dòng nào.

    Tính trên lưới THÔ 256px rồi phóng to: ranh giới này vốn mềm và nằm giữa hai cái đầu, đo
    chính xác tới pixel ở khổ 44MP là trả tiền cho một chi tiết không ai nhìn.
    """
    if index is None or faces is None or len(faces) <= 1:
        return None
    h, w = shape
    long_edge = max(h, w, 1)
    k = min(1.0, 256.0 / long_edge)
    gh, gw = max(1, round(h * k)), max(1, round(w * k))
    yy, xx = np.mgrid[0:gh, 0:gw].astype(np.float32)
    best = None
    d_best = None
    for i, f in enumerate(faces):
        c = (np.asarray(f.eye_l, np.float32) + np.asarray(f.eye_r, np.float32)) * 0.5 * k
        d = (xx - float(c[0])) ** 2 + (yy - float(c[1])) ** 2
        if d_best is None:
            d_best, best = d, np.zeros((gh, gw), np.int32)
        else:
            closer = d < d_best
            d_best = np.where(closer, d, d_best)
            best = np.where(closer, np.int32(i), best)
    if best is None or not (0 <= int(index) < len(faces)):
        return None
    own = (best == int(index)).astype(np.float32)
    own = cv2.resize(own, (w, h), interpolation=cv2.INTER_LINEAR)
    return np.clip(own, 0.0, 1.0)


def apply_hair(bgr: np.ndarray, faces, p, t, cache: dict | None = None,
               index: int | None = None, src: np.ndarray | None = None) -> np.ndarray:
    """
    Nhuộm tóc trên KHUNG ĐẦY ĐỦ. Cường độ 0 / nhóm tắt / không có mặt ⇒ trả ĐÚNG mảng vào.

    `faces` là danh sách khuôn mặt Ở TOẠ ĐỘ KHUNG ĐẦY ĐỦ (không phải mảnh cắt) — dùng để lấy
    IPD (đơn vị của mọi núm) và để chia mái tóc khi ảnh nhiều người.

    `src` LÀ ẢNH DÙNG ĐỂ DỰNG MASK, `bgr` là ảnh được VẼ LÊN. Hai thứ khác nhau trên đường
    pipeline thật: `bgr` ở đó đã qua Color/Tone nên nó ĐỔI theo mỗi nấc thanh màu, trong khi
    mask được memo trong `cache` — đưa cùng một ảnh vào cả hai vai là memo trả mask của tấm
    ảnh CŨ mà không ai biết. Đây đúng là cạm bẫy `pipeline.py` đã ghi nguyên văn ở nhánh
    `strayhair.background_frame` ("ẢNH NGUỒN là `bgr` — THAM SỐ của hàm, tức tấm CHƯA qua
    Color/Tone… sai một cách im lặng"). Bỏ trống `src` ⇒ dùng chính `bgr`, đúng cho mọi lời
    gọi trần và cho bộ kiểm.

    Lab blend that KEEPS L* + modulation by the ORIGINAL L*, the same formula as lipstick. The
    modulation here uses its OWN knobs (`makeup_hair_shade_*`) because the L* range of a head of
    hair is many times wider than that of the lips: borrowing the lipstick factors would push
    shadows over the ceiling and wash out highlights.
    """
    if not touched_hair(p, index):
        return bgr
    if not faces:
        return bgr
    g = for_face(p, index)
    hp = getattr(g, "hair", None)
    amount = norm(getattr(hp, "amount", 0.0))
    if amount <= 0.0:
        return bgr

    ipd = float(faces[0].ipd)
    a = hair_alpha(src if src is not None else bgr, ipd, t, cache)
    if a is None or float(a.max()) <= 1e-4:
        return bgr
    share = hair_share(bgr.shape[:2], faces, index)
    if share is not None:
        a = a * share
        if float(a.max()) <= 1e-4:
            return bgr

    c = np.asarray(getattr(hp, "color", [0.5, 0.5, 0.5]), np.float32).reshape(1, 1, 3)
    tgt = cv2.cvtColor(np.clip(c, 0.0, 1.0), cv2.COLOR_BGR2Lab)[0, 0]
    a_t, b_t = float(tgt[1]), float(tgt[2])

    lab = to_lab(bgr)
    L = lab[:, :, 0]

    L_low = blur(L, px(ipd, _k(t, "makeup_shade_radius")))
    core = a > 0.5
    ref = float(np.median(L_low[core])) if core.any() else float(np.median(L_low[a > 1e-4]))
    gain = _k(t, "makeup_hair_shade_gain")
    lo, hi = _k(t, "makeup_hair_shade_lo"), _k(t, "makeup_hair_shade_hi")
    mmax = float(getattr(t, "makeup_max", 0.80))

    # CHIA DẢI (25/09): mọi phép từ đây tới cuối là TỪNG PIXEL (trừ cvtColor, chạy nguyên khung),
    # nên mỗi dải làm đúng dãy phép cũ trên lát hàng của nó — trùng từng bit, xem
    # `tests/test_pmap.py` mục «apply_hair». Ghép cuối bằng `where` thay cho gom/rải theo mặt
    # nạ boolean (`out[sel] = …` một luồng — riêng dòng ấy 24 ms ở 1800 px): cùng giá trị ở mọi
    # pixel. Đo trên ảnh Boss 1800 px: 37,9 → 11,6 ms mỗi nấc kéo thanh màu.
    out_lab = np.empty(lab.shape, lab.dtype)
    sel = np.empty(a.shape, bool)

    def pha(r0: int, r1: int) -> None:
        shade = np.clip(1.0 + gain * (ref - L_low[r0:r1]) / 100.0, lo, hi).astype(np.float32)
        aw = a[r0:r1] * amount * mmax
        lb, ob = lab[r0:r1], out_lab[r0:r1]
        ac, bc = lb[:, :, 1], lb[:, :, 2]
        ob[:, :, 0] = lb[:, :, 0]
        ob[:, :, 1] = ac + (a_t * shade - ac) * aw
        ob[:, :, 2] = bc + (b_t * shade - bc) * aw
        sel[r0:r1] = aw > 1e-5

    pbands(pha, a.shape[0])
    conv = cv2.cvtColor(out_lab, cv2.COLOR_Lab2BGR)
    out = np.empty(bgr.shape, bgr.dtype)

    def ghep(r0: int, r1: int) -> None:
        out[r0:r1] = np.where(sel[r0:r1, :, None], np.clip(conv[r0:r1], 0.0, 1.0), bgr[r0:r1])

    pbands(ghep, out.shape[0])
    return out


# =================================================================================================
# TRÍCH BẢNG MÀU TỪ ẢNH SẢN PHẨM  (feedback vòng 2, mục B.4)
# =================================================================================================
#
# Đại ca: "tải ảnh sản phẩm makeup của công ty lên, AI phân tích ảnh, trích màu, thêm vào bảng
# màu, cho đặt tên". Phần engine là hai câu hỏi, và câu thứ nhất mới là câu khó:
#
#   1. PIXEL NÀO LÀ MÀU CỦA SẢN PHẨM?   ảnh sản phẩm gồm 80–95% thứ KHÔNG phải màu son: phông
#                                       studio trắng/đen/xám, thân vỏ nhựa, chữ in, bóng đổ.
#   2. GOM CHÚNG THÀNH MẤY MÀU?          phần này là bài toán lượng tử hoá màu quen thuộc.
#
# ------------------------------------------------------------------------------------------------
# LỌC: HAI ĐIỀU KIỆN, KHÔNG CẦN PHÂN VÙNG NGỮ NGHĨA
# ------------------------------------------------------------------------------------------------
# Phông studio, vỏ nhựa trắng/đen, chữ in, bóng đổ — TẤT CẢ đều là màu TRUNG TÍNH: trong Lab
# chúng nằm sát trục L, tức chroma C = √(a²+b²) gần 0. Còn màu mỹ phẩm thì theo định nghĩa là
# màu CÓ SẮC. Nên chỉ cần một ngưỡng chroma là loại được cả bốn thứ cùng lúc, không cần model
# phân vùng nào. Điều kiện thứ hai chặn hai đầu mút của L*: vùng cháy sáng (specular trên vỏ
# bóng) và vùng đen kịt (chữ, bóng sâu) mang hue rác vì tín hiệu màu ở đó gần bằng nhiễu.
#
# ------------------------------------------------------------------------------------------------
# GOM CỤM: MEDIAN-CUT, KHÔNG PHẢI K-MEANS — ĐO ĐƯỢC, KHÔNG PHẢI CHỌN THEO CẢM TÍNH
# ------------------------------------------------------------------------------------------------
# 5 ảnh sản phẩm thử (bullet + swatch cắt từ PIXEL SON THẬT trên môi thật của ảnh demo, dán lên
# phông studio trắng/đen/xám kèm vỏ hộp và chữ in). Sai số = ΔE76 trong Lab giữa màu trả về và
# màu son tham chiếu (trung vị của chính vùng son đã dán):
#
#       ngưỡng chroma   thuật toán   ΔE p50   ΔE max
#             4         k-means       7.11     11.60
#             4         median-cut    6.54     12.67
#             7         k-means       5.93     11.65
#             7         median-cut    5.62      6.87
#            10         k-means       9.40     11.03
#            10         median-cut    4.61      7.13     <- chọn ngưỡng
#            14         k-means       5.55     11.44
#            14         median-cut    4.79      7.65
#
# median-cut THẮNG ở mọi ngưỡng, và thắng ở cả hai đầu (trung vị lẫn ca tệ nhất). Lý do không
# phải may: k-means tối thiểu hoá phương sai TỔNG, nên nó dồn tâm cụm về chỗ ĐÔNG pixel — trên
# ảnh sản phẩm, chỗ đông pixel là dải chuyển sắc giữa bóng và cao sáng của bullet, không phải
# màu son. median-cut chia theo BỀ RỘNG hộp màu nên nó tách dải chuyển sắc ra thành hộp riêng
# và để lõi màu yên. median-cut còn TẤT ĐỊNH tuyệt đối (chỉ argsort ổn định), trong khi k-means
# phụ thuộc seed — với một tính năng mà người dùng sẽ ĐẶT TÊN cho màu rồi lưu lại, cùng một ảnh
# phải luôn ra cùng một màu.
#
# Quét tiếp số hộp và ngưỡng gộp (cùng 5 ảnh, ngưỡng chroma 10):
#
#       số hộp   gộp ΔE<   ΔE p50   ΔE max   số màu trả về
#          4        0        5.43     7.13        4.0
#          6        0        5.43     7.13        6.0
#          6        8        5.43     7.13        5.8
#          6       12        3.23     7.13        4.6      <- chọn
#          8       12        3.23    13.09        5.0
#         12        8        5.50    12.14       10.4
#
# 6 hộp + gộp ΔE < 12 cho ΔE trung vị 3.23 — sát ngưỡng vừa-nhận-ra-được của mắt (ΔE ≈ 2.3).
# 8 hộp cho cùng trung vị nhưng ca tệ nhất xấu gần gấp đôi: chia nhỏ quá thì một hộp rơi trọn
# vào vệt cao sáng và vệt đó lại đông pixel hơn lõi màu.
#
# CHIA ĐÔI THEO SỐ LƯỢNG (median) chứ không theo giữa khoảng: đó là điểm khác nhau giữa
# median-cut và box-cut, và nó là lý do vệt cao sáng thưa pixel không kéo được tâm hộp đi.

#: Chroma tối thiểu (Lab, thang a/b −127..127) để một pixel được coi là MANG MÀU.
MIN_CHROMA = 10.0

#: Dải L* tin được. Ngoài dải này hue là nhiễu — xem ghi chú lọc ở trên.
LIGHTNESS_RANGE = (8.0, 96.0)

#: Số hộp median-cut trước khi gộp.
SPLIT_BOXES = 6

#: Hai màu cách nhau dưới ngưỡng ΔE76 này là MỘT màu với mắt người. Gộp lại thay vì trả hai dòng
#: gần giống nhau — bảng màu để chọn son, không phải để liệt kê cụm.
MERGE_DE = 12.0

#: Cạnh dài của ảnh làm việc. Trích màu là thống kê trên phân bố màu, không cần chi tiết: 512 px
#: đã cho hơn 260k mẫu, thừa xa mức bão hoà của một phép lượng tử hoá 6 hộp.
WORK_LONG_EDGE = 512

#: Bỏ những màu chiếm dưới ngần này phần của tập pixel MANG MÀU. Dưới 1.5% thường là mép chuyển
#: sắc hoặc viền JPEG, không phải một tông sản phẩm.
MIN_RATIO = 0.015


def _median_cut(samples: np.ndarray, boxes: int) -> tuple[np.ndarray, np.ndarray]:
    """
    Median-cut trong Lab. Trả (tâm hộp, số pixel mỗi hộp). TẤT ĐỊNH.

    Mỗi vòng: chọn hộp có (bề rộng cạnh dài nhất × số pixel) lớn nhất, cắt đôi theo TRUNG VỊ của
    cạnh đó. Nhân với số pixel để một hộp rộng nhưng chỉ có vài chục pixel (vệt cao sáng) không
    ăn mất lượt chia của hộp mang phần lớn màu.
    """
    idx_boxes: list[np.ndarray] = [np.arange(len(samples))]
    while len(idx_boxes) < boxes:
        scores = []
        for b in idx_boxes:
            s = samples[b]
            scores.append(float((s.max(0) - s.min(0)).max()) * len(b) if len(b) >= 2 else -1.0)
        pick = int(np.argmax(scores))
        if scores[pick] <= 0.0:
            break                                  # không còn hộp nào chia được
        idx = idx_boxes.pop(pick)
        s = samples[idx]
        axis = int(np.argmax(s.max(0) - s.min(0)))
        order = idx[np.argsort(s[:, axis], kind="stable")]
        half = len(order) // 2
        idx_boxes.extend([order[:half], order[half:]])
    centres = np.stack([samples[b].mean(0) for b in idx_boxes]).astype(np.float32)
    counts = np.asarray([len(b) for b in idx_boxes], np.int64)
    return centres, counts


def _hex_of(bgr01) -> str:
    b, g, r = (int(round(float(c) * 255.0)) for c in bgr01)
    return f"#{max(0, min(255, r)):02X}{max(0, min(255, g)):02X}{max(0, min(255, b)):02X}"


def extract_colors(bgr: np.ndarray, count: int = 6) -> dict:
    """
    Trích bảng màu từ một ảnh SẢN PHẨM. `bgr` là float32 0..1 (convention `core.to_float`).

    Trả dict:
        colors  list[{hex, bgr:[b,g,r] 0..1, ratio, ratio_image, lab, chroma}] — sắp theo độ nổi bật
        kept    tỉ lệ pixel được coi là mang màu (chẩn đoán: quá thấp = ảnh gần như trung tính)
        note    lý do khi không trích được màu nào

    `bgr` trả về ĐÚNG convention của `LipsParams.color` / `BlushParams.color`: list BGR 0..1, nên
    UI gán thẳng vào params không cần đổi hệ nào — đó là chỗ dễ sinh lỗi im lặng nhất (một lần
    đảo R↔B là cả bảng màu sai mà không có gì báo).
    """
    img = np.asarray(bgr, np.float32)
    h, w = img.shape[:2]
    scale = min(1.0, WORK_LONG_EDGE / max(h, w, 1))
    if scale < 1.0:
        img = cv2.resize(img, (max(1, round(w * scale)), max(1, round(h * scale))),
                         interpolation=cv2.INTER_AREA)
    img = np.clip(img, 0.0, 1.0)

    lab = cv2.cvtColor(img, cv2.COLOR_BGR2Lab)
    L, a, b = lab[..., 0], lab[..., 1], lab[..., 2]
    chroma = np.hypot(a, b)
    keep = ((chroma >= MIN_CHROMA)
            & (L >= LIGHTNESS_RANGE[0]) & (L <= LIGHTNESS_RANGE[1]))
    total = int(keep.size)
    kept = int(keep.sum())
    if kept < 200:
        return {"colors": [], "kept": kept / max(total, 1),
                "note": "ảnh gần như không có pixel mang màu — có thể là ảnh trung tính hoặc "
                        "vùng sản phẩm quá nhỏ trong khung"}

    samples = lab[keep].astype(np.float32)
    centres, counts = _median_cut(samples, max(2, int(SPLIT_BOXES)))

    # Gộp các tâm gần nhau, ưu tiên hộp đông pixel làm hạt nhân — trung bình CÓ TRỌNG SỐ nên
    # hộp lớn kéo tâm, không phải hộp nào gộp sau cũng dịch tâm như nhau.
    merged: list[list] = []
    for i in np.argsort(counts)[::-1]:
        c, n = centres[i].astype(np.float64), int(counts[i])
        for row in merged:
            if float(np.linalg.norm(row[0] - c)) < MERGE_DE:
                row[0] = (row[0] * row[1] + c * n) / (row[1] + n)
                row[1] += n
                break
        else:
            merged.append([c, n])
    # ĐỘ PHỦ PHẢI ĐO LẠI, KHÔNG ĐƯỢC LẤY SỐ PIXEL CỦA HỘP.
    #
    # median-cut cắt theo TRUNG VỊ nên mọi hộp có số pixel gần bằng nhau theo cấu trúc — đo được
    # trên ảnh thử: 25% / 25% / 12.5% / 12.5%, đúng luỹ thừa của 2. Xếp hạng theo con số đó là
    # xếp hạng theo thứ tự chia hộp chứ không theo màu nào chiếm nhiều diện tích, và khi hai hộp
    # hoà nhau thì thứ tự do argsort quyết định — tức là do may. Đã thấy hậu quả: ảnh
    # `son_nau_nen_trang` trả về lõi trầm nhất làm màu #1 với ΔE 16.9, trong khi cụm đúng nằm
    # ngay dưới nó cùng "25%".
    #
    # Gán lại từng pixel về tâm GẦN NHẤT rồi đếm thì độ phủ là độ phủ thật. Một bước Lloyd sau
    # đó (tâm ← trung bình các pixel vừa nhận) đưa tâm về đúng trọng tâm cụm của nó — đo được
    # ΔE trung vị 3.23 → 2.86. Vẫn TẤT ĐỊNH tuyệt đối: hạt giống là median-cut, không có seed
    # ngẫu nhiên nào ở bất kỳ bước nào.
    if merged:
        C = np.stack([np.asarray(r[0], np.float32) for r in merged])
        lbl = np.argmin(((samples[:, None, :] - C[None, :, :]) ** 2).sum(2), axis=1)
        counts2 = np.bincount(lbl, minlength=len(C))
        merged = []
        for j in range(len(C)):
            if counts2[j] == 0:
                continue
            merged.append([samples[lbl == j].mean(0).astype(np.float64), int(counts2[j])])
    merged.sort(key=lambda r: -r[1])

    out = []
    for c, n in merged:
        ratio = n / max(kept, 1)
        if ratio < MIN_RATIO and out:
            continue
        lab_px = np.asarray(c, np.float32).reshape(1, 1, 3)
        bgr_px = np.clip(cv2.cvtColor(lab_px, cv2.COLOR_Lab2BGR)[0, 0], 0.0, 1.0)
        out.append({
            "hex": _hex_of(bgr_px),
            "bgr": [round(float(v), 5) for v in bgr_px],
            "ratio": round(float(ratio), 5),
            "ratio_image": round(float(n / max(total, 1)), 5),
            "lab": [round(float(v), 2) for v in c],
            "chroma": round(float(np.hypot(c[1], c[2])), 2),
        })
        if len(out) >= max(1, int(count)):
            break
    return {"colors": out, "kept": round(kept / max(total, 1), 5), "note": ""}


def extract_colors_file(path: str, count: int = 6) -> dict:
    """`extract_colors` từ đường dẫn file. Ném FileNotFoundError nếu không đọc được ảnh."""
    from . import core as _core

    img = _core.imread(str(path))
    if img is None:
        raise FileNotFoundError(f"Không đọc được ảnh: {path}")
    return extract_colors(_core.to_float(img), count=count)


def reference_colour_file(path: str, region: str) -> dict:
    """Explicit regional colour sample from the largest reference face, not makeup inference.

    Returns the existing palette schema. Only the chosen colour is offered; the user chooses
    whether to apply it and the strength. No face pixels, identity, or inferred makeup amounts
    are transferred. This is not an automatic makeup estimator: MK-04 measured that approach as
    failing (8/10 bare faces read as made up) and it was removed.
    """
    from . import core as _core, landmarks, tuning

    if region not in ("lips", "cheeks", "eyeshadow"):
        raise ValueError("Unknown reference region")
    img = _core.imread(str(path))
    if img is None:
        raise FileNotFoundError(f"Không đọc được ảnh: {path}")
    scale = min(1.0, 1200.0 / max(img.shape[:2]))
    if scale < 1.0:
        img = cv2.resize(img, (max(1, round(img.shape[1] * scale)), max(1, round(img.shape[0] * scale))), interpolation=cv2.INTER_AREA)
    image = _core.to_float(img)
    faces = landmarks.detect(image)
    if not faces:
        return {"colors": [], "kept": 0.0, "note": "No face found in the reference photo."}
    face = max(faces, key=lambda f: f.ipd)
    t = tuning.EngineTuning()
    mc = MaskCache(image, face, t)
    indices = {"lips": (0,), "cheeks": (1, 2), "eyeshadow": (3, 4)}[region]
    mask = np.maximum.reduce([_reduction_mask(mc, t, i) for i in indices])
    valid = mask > max(0.05, float(mask.max()) * 0.5)
    if int(valid.sum()) < 16:
        return {"colors": [], "kept": 0.0, "note": "The selected reference region is too small or covered."}
    lab = np.median(to_lab(image[valid].reshape(-1, 1, 3))[:, 0], axis=0).astype(np.float32)
    bgr = np.clip(cv2.cvtColor(lab.reshape(1, 1, 3), cv2.COLOR_Lab2BGR)[0, 0], 0, 1)
    rgb8 = np.rint(bgr[::-1] * 255).astype(int)
    kept = float(valid.mean())
    return {"colors": [{"hex": "#%02X%02X%02X" % tuple(rgb8), "bgr": bgr.tolist(),
                        "ratio": 1.0, "ratio_image": kept, "lab": lab.tolist(),
                        "chroma": float(np.hypot(lab[1], lab[2]))}],
            "kept": kept, "note": "A colour sample from the largest reference face, not automatic makeup transfer."}
