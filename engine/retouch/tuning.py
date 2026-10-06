"""
Tham số THUẬT TOÁN — tầng dưới của slider người dùng, và là thứ Control Center chỉnh được.

=================================================================================================
VÌ SAO TÁCH LÀM HAI TẦNG
=================================================================================================
    params.py   →  slider NGƯỜI DÙNG.   "Freckles & Acne = 55"      lưu trong preset của ảnh
    tuning.py   →  núm THUẬT TOÁN.      "dog_sigma_small = 0.004"   lưu trong cấu hình app

Người chỉnh ảnh không cần biết DoG là gì, họ chỉ kéo một thanh. Nhưng người DỰNG preset cho
studio thì cần vặn được vào bên trong: da người châu Á ở studio đèn softbox cần ngưỡng dò mụn
khác hẳn da tàn nhang chụp ngoài trời. Trộn hai tầng vào một là hoặc giấu mất chỗ vặn, hoặc
bày ra một bảng 80 thanh trượt mà không ai dùng nổi.

=================================================================================================
MỌI NÚM TỰ MÔ TẢ ĐƯỢC — Control Center KHÔNG cần viết tay UI
=================================================================================================
Mỗi trường đi kèm metadata (nhãn, khoảng hợp lệ, đơn vị, giải thích) qua `Knob`. Gọi
`EngineTuning.schema()` là ra JSON đủ để render toàn bộ bảng điều khiển. Thêm một thuật toán mới
= thêm một dòng ở đây, Control Center tự có thêm núm, không phải sửa UI.

ĐƠN VỊ `ipd` LÀ QUAN TRỌNG NHẤT. Núm mang đơn vị đó là TỈ LỆ so với khoảng cách hai đồng tử,
không phải pixel. Nhờ vậy cùng một giá trị cho kết quả giống hệt nhau trên proxy 1600px và ảnh
gốc 5464px — điều kiện sống còn để ảnh xuất ra khớp ảnh vừa duyệt.

=================================================================================================
ĐI LẠI TRONG FILE 2 892 DÒNG NÀY
=================================================================================================
Toàn bộ nội dung là MỘT dataclass `EngineTuning`, chia thành 30 mục theo cụm thuật toán bằng
dòng mốc `    # ── <tên mục> ──`. Liệt kê mục lục:

    grep -n '^    # ──' engine/retouch/tuning.py

(Neo `^    # ──` chứ không phải `# ──` trần: dấu mốc luôn thụt đúng bốn dấu cách vì nó nằm
trong thân dataclass, còn `# ──` trần thì bắt thêm hai dòng của CHÍNH đoạn văn này và trả về
32 — một mục lục tự đếm nhầm chính nó.)

Mật độ chú thích ở đây thấp hơn hẳn `pipeline.py`, và ĐÓ KHÔNG PHẢI THIẾU SÓT: mỗi núm đã tự
mang `label`/`help`/`label_en`/`help_en` qua `K(...)`, tức lời giải thích nằm TRONG dữ liệu và đi
thẳng ra Trung tâm cấu hình. Thêm chú thích Python cạnh chúng là dựng nguồn sự thật thứ hai cho
cùng một câu — đúng bệnh §C-8. Chỉ viết chú thích ở đây khi cần kể VÌ SAO một con số là con số
đó, thứ không thuộc về câu trợ giúp của người dùng.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field, fields
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class Knob:
    """Metadata của một núm. Đủ để Control Center render mà không cần biết nó làm gì."""

    label: str
    lo: float
    hi: float
    step: float = 0.001
    unit: str = ""          # 'ipd' | 'px' | '°' | '×' | '' — 'ipd' nghĩa là tỉ lệ theo IPD
    group: str = "Chung"
    help: str = ""
    label_en: str = ""
    help_en: str = ""


def K(label: str, lo: float, hi: float, step: float = 0.001,
      unit: str = "", group: str = "Chung", help: str = "",
      label_en: str = "", help_en: str = "") -> dict[str, Any]:
    return {"knob": Knob(label, lo, hi, step, unit, group, help, label_en, help_en)}


#: Meta của từng NHÓM núm — tên tiếng Anh và nhóm này ảnh hưởng chức năng nào trên UI.
#: Control Center đọc qua `EngineTuning.groups_meta()`; key phải khớp đúng `group=` của các núm.
GROUP_META: dict[str, dict[str, str]] = {
    "Màu": {
        "en": "Color",
        "affects_vi": "Ảnh hưởng các thanh chỉnh màu toàn ảnh kiểu Camera Raw trong panel Color "
                      "(Highlight, Shadow, White, Black, Contrast, Texture, Clarity, Dehaze, "
                      "Vibrance) — bước chạy đầu tiên, trước mọi chỉnh sửa chân dung.",
        "affects_en": "Affects the Camera Raw-style whole-image sliders in the Color panel "
                      "(Highlights, Shadows, Whites, Blacks, Contrast, Texture, Clarity, Dehaze, "
                      "Vibrance) — the first step, before any portrait edit.",
    },
    "Bóp mặt": {
        "en": "Face Reshape",
        "affects_vi": "Ảnh hưởng toàn bộ nhóm Face Reshape (Face Shape, Eyes, Nose, Mouth…) — "
                      "cách app biến dạng khuôn mặt mượt đến đâu và vùng ngoài mặt được che chắn "
                      "thế nào để tóc, tai, hậu cảnh không bị kéo theo.",
        "affects_en": "Affects the whole Face Reshape group (Face Shape, Eyes, Nose, Mouth…) — "
                      "how smoothly the app warps the face and how the area outside it is "
                      "shielded so hair, ears and background don't get dragged along.",
    },
    "Mask": {
        "en": "Masking",
        "affects_vi": "Ảnh hưởng MỌI chức năng chỉnh da trong tab Portrait Retouching — mask da "
                      "quyết định chỗ nào được coi là da (kể cả phần trán trên face mesh), biên "
                      "mềm ra sao, và mống mắt được bảo vệ thế nào.",
        "affects_en": "Affects EVERY skin feature in the Portrait Retouching tab — the skin mask "
                      "decides what counts as skin (including the forehead above the face mesh), "
                      "how soft its edges are, and how the iris is protected.",
    },
    "Tách tần số": {
        "en": "Frequency Separation",
        "affects_vi": "Ảnh hưởng nhóm làm mịn da trong tab Portrait Retouching — các thanh Freq "
                      "Sep, High/Low Frequency, Textured Smoothing, Skin Softening: cách app xoá "
                      "mảng loang mà vẫn giữ lỗ chân lông. Kèm cả bốn nút KẾT CẤU BỀ MẶT "
                      "(None / Matte / Satin / Dewy) và thanh Glossiness — mười núm `surf_*` "
                      "quyết định thứ gì được coi là 'đốm bóng' và bốn nút đó tạo hình nó ra sao.",
        "affects_en": "Affects the skin-smoothing group in the Portrait Retouching tab — the Freq "
                      "Sep, High/Low Frequency, Textured Smoothing and Skin Softening sliders: "
                      "how the app clears blotches while keeping pores intact. Also the four "
                      "SURFACE buttons (None / Matte / Satin / Dewy) and the Glossiness slider — "
                      "the ten `surf_*` knobs decide what counts as 'shine' and how those four "
                      "buttons shape it.",
    },
    "Khuyết điểm": {
        "en": "Blemishes",
        "affects_vi": "Ảnh hưởng nhóm Blemish Removal trong tab Portrait Retouching (Blemish, "
                      "Acne/Freckle, Remove Moles) — cách app tìm, phân loại và vá mụn, tàn "
                      "nhang, nốt ruồi.",
        "affects_en": "Affects the Blemish Removal group in the Portrait Retouching tab (Blemish, "
                      "Acne/Freckle, Remove Moles) — how the app finds, classifies and patches "
                      "acne, freckles and moles.",
    },
    "Nếp nhăn": {
        "en": "Wrinkles",
        "affects_vi": "Ảnh hưởng mười thanh giảm nếp nhăn theo vùng trong tab Portrait Retouching "
                      "(Forehead, Eye Wrinkles, Smile Lines, Neck…) — cách app dò rãnh nhăn và "
                      "giảm chúng mà không làm mờ da.",
        "affects_en": "Affects the ten per-region wrinkle sliders in the Portrait Retouching tab "
                      "(Forehead, Eye Wrinkles, Smile Lines, Neck…) — how the app detects wrinkle "
                      "grooves and reduces them without blurring skin.",
    },
    "Dodge & Burn": {
        "en": "Dodge & Burn",
        "affects_vi": "Ảnh hưởng hai thanh Even và Sculpt trong tab Portrait Retouching — cách "
                      "app làm đều mảng loang sáng tối và tạo khối (viền hàm, cánh mũi, vùng T) "
                      "cho khuôn mặt.",
        "affects_en": "Affects the Even and Sculpt sliders in the Portrait Retouching tab — how "
                      "the app evens out tonal blotches and sculpts form (jawline, nose sides, "
                      "T-zone) on the face.",
    },
    # 05/09: nhóm này đã được `registry.lighting_engine.subgroups` NHẮC TÊN từ 04/09 mà chưa có
    # núm nào — bốn hằng của `relight.py` nay lên núm.
    "Ánh sáng 3D": {
        "en": "3D Lighting",
        "affects_vi": "Ảnh hưởng ba thanh Ánh sáng 3D trong tab Chỉnh chân dung (Cường độ đèn, "
                      "Làm dịu đèn có sẵn, Khử bóng đổ) — khối chủ thể nổi tới đâu khi suy pháp "
                      "tuyến từ chiều sâu, softbox lớn nhất mềm tới đâu, trần cường độ đèn ảo, "
                      "và trần nâng/san của hai phép trên da.",
        "affects_en": "Affects the three 3D Lighting sliders in Portrait Retouching (Relight, "
                      "Fade Existing Light, Remove Cast Shadows) — how much relief the subject "
                      "gets when normals are derived from depth, how soft the largest softbox "
                      "is, the virtual lamp's intensity ceiling, and the lift/flatten ceiling of "
                      "the two skin passes.",
    },
    "Bóng đổ": {
        "en": "Shadow Engine",
        "affects_vi": "Ảnh hưởng thanh «Khử bóng đổ trên phông» — mảng tối trên phông phải thiếu "
                      "sáng bao nhiêu mới được gọi là bóng, và mặt nạ bóng phải đứng cách người "
                      "bao xa. Không đụng bóng TRÊN DA (nhóm Ánh sáng 3D lo phần ấy).",
        "affects_en": "Affects the Remove Backdrop Shadow slider — how much darker than the "
                      "fitted backdrop a patch must be before it counts as a shadow, and how far "
                      "the shadow mask must stay from the subject. Shadows ON SKIN are not "
                      "touched here (that is the 3D Lighting group).",
    },
    "Cắt & xoay": {
        "en": "Crop Engine",
        "affects_vi": "Ảnh hưởng nút «Cắt tự động» của panel Cắt & xoay — khung nó đề xuất chừa "
                      "bao nhiêu phía trên đỉnh đầu và bao nhiêu dưới cằm. Góc xoay, hộp cắt và "
                      "phối cảnh vẫn là tham số của TỪNG ẢNH, không có núm ở đây.",
        "affects_en": "Affects the Auto-crop button in the Crop panel — how much room the "
                      "suggested frame leaves above the crown and below the chin. Rotation, the "
                      "crop box and perspective stay PER-PHOTO parameters with no knob here.",
    },
    "Tông da": {
        "en": "Skin Tone",
        "affects_vi": "Ảnh hưởng nhóm Skin Tone (Unify, Temperature, Tint, Radiance, Rosy) và "
                      "thanh Reduce Shine — cách app đều màu da, chỉnh sắc ấm lạnh riêng cho da "
                      "và hạ bóng dầu.",
        "affects_en": "Affects the Skin Tone group (Unify, Temperature, Tint, Radiance, Rosy) and "
                      "the Reduce Shine slider — how the app evens skin color, warms or cools "
                      "skin separately from the image, and reduces oily shine.",
    },
    "Vùng dưới mắt": {
        "en": "Under-Eye",
        "affects_vi": "Ảnh hưởng hai thanh Dark Circles và Eye Bags trong tab Portrait "
                      "Retouching — cách app làm sáng quầng thâm và làm phẳng bọng mắt mà vẫn "
                      "giữ hốc mắt có khối.",
        "affects_en": "Affects the Dark Circles and Eye Bags sliders in the Portrait Retouching "
                      "tab — how the app brightens dark circles and flattens eye bags while "
                      "keeping the eye socket's natural depth.",
    },
    "Makeup": {
        "en": "Makeup",
        "affects_vi": "Ảnh hưởng tab Makeup — SON MÔI (biên mềm ra sao, phình hay hụt so với môi "
                      "thật, trần 'tự nhiên' khi kéo hết slider, lưới an toàn chống son dính "
                      "răng, bốn chất son tint/matte/velvet/gloss và kiểu ombre), MASCARA "
                      "(cổng và độ dày hàng mi), KÍNH ÁP TRÒNG (bảo vệ đồng tử + đốm bắt sáng, "
                      "vành limbal) và NHUỘM TÓC (sàn cắt mask, độ bám khối sáng-tối). Kèm thanh "
                      "KHỬ VÂN/VẢY MÔI — thanh đó nằm ở tab Retouch nhưng thuật toán sống ở đây.",
        "affects_en": "Affects the Makeup tab — LIPS (edge softness, over/under-shoot against the "
                      "real lip line, the 'natural' ceiling at full slider, the safety net that "
                      "keeps lipstick off teeth, the four finishes tint/matte/velvet/gloss and "
                      "the ombré style), MASCARA (lash gate and thickness), CONTACT LENSES "
                      "(pupil and catchlight protection, limbal ring) and HAIR DYE (mask cutoff, "
                      "shading follow). Also the LIP-FLAKE slider — that one lives in the "
                      "Retouch tab but its algorithm lives here.",
    },
    "Chống lộ": {
        "en": "Grain Matching",
        "affects_vi": "Ảnh hưởng chế độ Grain Match — lớp hạt trả lại sau khi làm mịn để vùng da "
                      "đã xử lý không mịn bất thường so với phần còn lại của ảnh.",
        "affects_en": "Affects the Grain Match feature — the grain returned after smoothing so "
                      "processed skin doesn't look unnaturally clean next to the rest of the "
                      "photo.",
    },
    "Local contrast": {
        "en": "Local Contrast",
        "affects_vi": "Ảnh hưởng hai thanh Texture và Clarity trong nhóm chỉnh da — chiều tăng "
                      "chi tiết: làm rõ vân da, lỗ chân lông (Texture) và khối của khuôn mặt "
                      "(Clarity).",
        "affects_en": "Affects the Texture and Clarity sliders in the skin group — the enhancing "
                      "direction: crisping skin grain and pores (Texture) and the face's form "
                      "(Clarity).",
    },
    "Phông nền": {
        "en": "Background",
        "affects_vi": "Ảnh hưởng nhóm Background Refinement trong tab Background — thanh "
                      "Background Blur đi tới bán kính tối đa theo đường nào, biên tóc được gỡ "
                      "khỏi màu phông cũ mạnh tới đâu, độ mờ bám bản đồ độ sâu bằng mấy lớp, và "
                      "trần lượng hạt trả về vùng nền đã mờ. KHÔNG đổi trần bán kính.",
        "affects_en": "Affects the Background Refinement group in the Background tab — the path "
                      "the Background Blur slider takes to its maximum radius, how hard the hair "
                      "edge is unmixed from the old backdrop colour, how many levels the "
                      "depth-driven blur uses, and the ceiling on grain returned to the blurred "
                      "backdrop. Does NOT change the maximum radius.",
    },
    "Hiệu năng": {
        "en": "Performance",
        "affects_vi": "Ảnh hưởng tốc độ xử lý chân dung — vùng cắt quanh mặt mà app thực sự tính "
                      "toán; không đổi kết quả trừ khi đặt quá nhỏ. Kèm lúc nào model AI rời RAM "
                      "khi rảnh (đổi RAM lấy giây nạp lại, không đổi pixel).",
        "affects_en": "Affects portrait processing speed — the crop around the face the app "
                      "actually computes on; results are unchanged unless it is set too small. "
                      "Also when idle AI models leave RAM (RAM traded for reload seconds, no "
                      "pixel change).",
    },
    "Tự động": {
        "en": "Auto (AI Edit)",
        "affects_vi": "Ảnh hưởng nút AI Edit — cách app đo ảnh (đốm, nếp nhăn, bóng dầu, quầng "
                      "thâm), đoán nhóm chủ thể (trẻ em, người lớn tuổi, nam/nữ) rồi tự đặt các "
                      "thanh trượt.",
        "affects_en": "Affects the AI Edit button — how the app measures the photo (spots, "
                      "wrinkles, shine, dark circles), guesses the subject group (child, elderly, "
                      "male/female) and then sets the sliders itself.",
    },
}


@dataclass
class EngineTuning:
    """
    Toàn bộ núm thuật toán của engine. Giá trị mặc định là bộ đã hiệu chỉnh trên ảnh studio
    chân dung; đổi ở đây là đổi hành vi của mọi ảnh, khác với preset chỉ đổi một ảnh.
    """

    # ── Màu (Camera Raw) ───────────────────────────────────────────────────────────────
    color_hi_from: float = field(default=0.0, metadata=K(
        "Highlight: bắt đầu che", -3.0, 3.0, step=0.1, unit="khẩu", group="Màu",
        help="Tính từ xám trung tính. Mặt nạ vùng sáng bắt đầu có tác dụng từ mốc này. Kéo xuống "
             "âm là chạm cả vào trung gian; đẩy lên cao là chỉ cứu phần sát cháy.",
        label_en="Highlight: mask start",
        help_en="Measured from neutral gray. The highlight mask starts taking effect at this "
                "point. Pull it negative and it reaches into the midtones; push it high and only "
                "near-clipped areas get recovered."))
    color_hi_to: float = field(default=4.0, metadata=K(
        "Highlight: che hoàn toàn", 1.0, 7.0, step=0.1, unit="khẩu", group="Màu",
        help="Mốc mặt nạ đạt 1.0. Khoảng cách với mốc bắt đầu chính là độ mượt của dải chuyển "
             "tiếp — sát nhau quá sẽ thấy viền ở chỗ mặt nạ đổi.",
        label_en="Highlight: mask full",
        help_en="Point where the mask reaches 1.0. The gap to the start point is the smoothness "
                "of the transition band — set them too close together and you get a visible edge "
                "where the mask changes."))
    color_hi_strength: float = field(default=0.75, metadata=K(
        "Highlight: biên độ", 0.2, 1.0, step=0.05, group="Màu",
        help="Thanh trượt ở mức tối đa kéo được bao nhiêu. 1.0 là kéo vùng sáng về gần như đen.",
        label_en="Highlight: strength",
        help_en="How far the slider can pull at its maximum. 1.0 drags highlights down to nearly "
                "black."))
    color_lo_from: float = field(default=-4.0, metadata=K(
        "Shadow: che hoàn toàn", -7.0, -1.0, step=0.1, unit="khẩu", group="Màu",
        help="Dưới mốc này mặt nạ vùng tối đạt 1.0.",
        label_en="Shadow: mask full",
        help_en="Below this point the shadow mask reaches 1.0."))
    color_lo_to: float = field(default=0.0, metadata=K(
        "Shadow: hết che", -3.0, 3.0, step=0.1, unit="khẩu", group="Màu",
        help="Trên mốc này vùng tối không còn được nâng. Để bằng 0 thì trung gian đứng yên.",
        label_en="Shadow: mask end",
        help_en="Above this point shadows are no longer lifted. At 0 the midtones stay untouched."))
    color_lo_strength: float = field(default=1.6, metadata=K(
        "Shadow: biên độ", 0.5, 3.0, step=0.1, group="Màu",
        help="Nhân với xám trung tính để ra mức nâng tối đa. Nâng theo phép CỘNG nên pixel đen "
             "tuyệt đối vẫn kéo lên được — nhân thì không.",
        label_en="Shadow: strength",
        help_en="Multiplied by neutral gray to get the maximum lift. The lift is ADDITIVE, so "
                "pure-black pixels can still be raised — a multiplicative one could not."))
    color_brilliance_radius: float = field(default=0.20, metadata=K(
        "Brilliance: bán kính nền", 0.02, 0.30, step=0.005, unit="×cạnh dài", group="Màu",
        help="Cỡ vùng mà mỗi pixel coi là 'xung quanh'. 20% cạnh dài, CHỌN BẰNG SỐ ĐO chứ không "
             "bằng suy luận: quét 0,08 · 0,11 · 0,15 · 0,20 trên 4 ảnh chân dung thật cho biên "
             "độ cục bộ 0,086 · 0,094 · 0,111 · 0,122 (Apple 0,140) mà VÀNH quanh đầu lại GIẢM "
             "0,203 · 0,183 · 0,171 · 0,138 khẩu — rộng ra thì vành nhỏ đi, vì mái tóc sẫm loãng "
             "hơn trong cửa sổ và phần tụt còn lại trải rộng gấp đôi. Chỉ ở 20% mới giữ đúng thứ "
             "tự Apple đo: nền càng sáng thì pixel càng bị kéo xuống. Nhỏ hơn 3% thì thanh này "
             "biến thành Clarity — nó bắt đầu đọc vân da thay vì đọc mảng sáng. "
             "Theo TỈ LỆ ẢNH, không theo pixel: đây là chốt giữ ảnh xuất giống ảnh vừa duyệt.",
        label_en="Brilliance: surround radius",
        help_en="How large a neighbourhood each pixel treats as its 'surround'. 20% of the long "
                "edge, CHOSEN BY MEASUREMENT rather than argument: sweeping 0.08 · 0.11 · 0.15 · "
                "0.20 over 4 real portraits gives surround spreads of 0.086 · 0.094 · 0.111 · "
                "0.122 (Apple: 0.140) while the HALO ring around the head FALLS 0.203 · 0.183 · "
                "0.171 · 0.138 stops — wider means a smaller ring, because the dark hair is "
                "diluted in the window and what remains is spread over twice the distance. Only "
                "at 20% does the ordering Apple measured hold: the brighter the surround, the "
                "harder the pixel is pulled down. Below 3% the slider turns into Clarity — it "
                "starts reading skin texture instead of broad bright areas. A FRACTION OF IMAGE "
                "SIZE, not pixels: this is what keeps the export matching the preview."))
    color_brilliance_lift: float = field(default=1.159, metadata=K(
        "Brilliance: biên độ nâng", 0.0, 2.0, step=0.025, unit="khẩu", group="Màu",
        help="Số khẩu nâng tối đa cho tông tối-vừa khi thanh kéo hết sang phải. 1,159 là số khớp "
             "được từ đường truyền của Apple (đỉnh nâng đo được +1,05 khẩu ở −2,9 khẩu). Mặt nạ "
             "là CHUÔNG chứ không phải bậc, nên đen sâu vẫn được chừa ra dù kéo hết cỡ.",
        label_en="Brilliance: lift amount",
        help_en="Maximum lift in stops for lower-midtones at full right throw. 1.159 is the value "
                "fitted to Apple's measured transfer curve (measured lift peaks at +1.05 stops, "
                "at −2.9 stops). The mask is a BELL, not a step, so deep blacks stay untouched "
                "even at full throw."))
    color_brilliance_pull: float = field(default=0.634, metadata=K(
        "Brilliance: biên độ kéo", 0.0, 1.5, step=0.025, unit="khẩu", group="Màu",
        help="Số khẩu kéo tối đa cho tông sáng. Thấp hơn biên độ nâng nhưng NHÌN thì mạnh hơn — "
             "trên thang hiển thị, 0,63 khẩu ở vùng sáng là 0,139 mức còn 1,05 khẩu ở vùng tối "
             "chỉ là 0,103 mức, đúng tỉ lệ 1,35:1 đo được ở Apple.",
        label_en="Brilliance: pull amount",
        help_en="Maximum pull in stops for the highlights. Lower than the lift amount yet it LOOKS "
                "stronger — on the display scale 0.63 stops up high is 0.139 levels while 1.05 "
                "stops down low is only 0.103, exactly the 1.35:1 ratio measured on Apple's."))
    color_brilliance_local: float = field(default=0.70, metadata=K(
        "Brilliance: mức đọc nền", 0.0, 1.0, step=0.05, group="Màu",
        help="Mặt nạ đọc nền xung quanh nhiều hay ít. Để 0 là thanh này thoái hoá thành một "
             "ĐƯỜNG CONG TOÀN ẢNH — trùng việc với Highlights/Shadows và mất đúng thứ làm nên "
             "Brilliance. Số đo trên iPhone: cùng độ sáng vào 0,66, nền tối cho 0,651 còn nền "
             "sáng cho 0,511 — biên độ 0,140, lớn hơn cả hiệu ứng toàn ảnh 0,053. "
             "0,70 chứ không phải 0,85: ở bán kính 20% thì quét 0,55 · 0,70 · 0,85 · 1,00 cho "
             "sai lệch so bảng cục bộ của Apple 0,036 · 0,013 · 0,049 · 0,077, tức đáy nằm ở "
             "0,70 — đẩy cao hơn là mức vào 0,35 bị kéo quá tay trong khi 0,66 lại tụt.",
        label_en="Brilliance: surround weighting",
        help_en="How strongly the mask reads the surrounding area. At 0 the slider degenerates "
                "into a GLOBAL CURVE — duplicating Highlights/Shadows and losing the very thing "
                "that makes Brilliance. Measured on iPhone: at the same input 0.66, a dark "
                "surround gives 0.651 and a bright one 0.511 — a 0.140 spread, larger than the "
                "0.053 global effect itself."))
    color_brilliance_chroma: float = field(default=0.45, metadata=K(
        "Brilliance: bù màu chỗ bị kéo", 0.0, 2.0, step=0.05, group="Màu",
        help="Chỉ bung sắc độ ở chỗ BỊ KÉO TỐI, không đụng chỗ được nâng. Kéo một mảng sáng bệt "
             "xuống mà chỉ hạ độ sáng thì nó ra xám đục; bung màu lại thì nó ra một mặt phẳng có "
             "màu. Để 0 là nền màu sẽ bợt đi. Tăng đều cả hai chiều là SAI — vùng tối vừa được "
             "nâng chính là tóc và bóng, bung màu ở đó là lôi nhiễu màu cảm biến lên. "
             "0,45 chọn bằng SỐ ĐO trên 3 ảnh chân dung thật: đó là mức làm độ rực C* của da và "
             "của vải/phông sau khi chỉnh bằng 1,03–1,06 lần ảnh gốc — tức Brilliance chỉ đổi "
             "TÔNG, không đổi độ rực. Để 0 thì tỉ lệ đó tụt còn 0,90–0,97 (bợt); đẩy lên 0,85 là "
             "1,14–1,21 và má ửng đỏ thấy rõ ở ảnh cận mặt.",
        label_en="Brilliance: chroma restore on pulled areas",
        help_en="Restores chroma ONLY where tone was pulled DOWN, never where it was lifted. "
                "Pulling a flat bright area down by luminance alone leaves it muddy gray; "
                "restoring chroma turns it back into a coloured surface. At 0 coloured backdrops "
                "go washed out. Boosting both directions equally is WRONG — the lifted shadows "
                "are hair and shading, and boosting chroma there drags up sensor colour noise. "
                "0.45 was chosen by MEASUREMENT on 3 real portraits: it is the level at which the "
                "C* colourfulness of skin and of fabric/backdrop after the edit lands at 1.03–1.06 "
                "times the original — Brilliance changes TONE, not colourfulness. At 0 that ratio "
                "drops to 0.90–0.97 (washed out); at 0.85 it reaches 1.14–1.21 and cheeks flush "
                "visibly on close-up faces."))
    # ── Tông cục bộ (HM-RT-07) — `retouch/tong_cuc_bo.py` ─────────────────────────────
    color_tcb_radius: float = field(default=0.10, metadata=K(
        "Tông cục bộ: bán kính vùng", 0.01, 0.20, step=0.005, unit="×cạnh dài", group="Màu",
        help="Cỡ vùng mà Vùng sáng/Vùng tối theo vùng và năm thanh cân tông coi là «cùng một mảng». "
             "Lớn thì cả khuôn mặt nhận cùng một mức nâng (giữ khối), nhỏ thì tiến về chỉnh từng "
             "pixel. Theo TỈ LỆ ẢNH, không theo pixel: xem trước và file xuất đọc cùng một vùng. "
             "0,10 chọn bằng SỐ ĐO (6 ảnh chân dung, vùng tối +60, eps 2): 0,02 · 0,04 · 0,06 · 0,10 "
             "cho quầng p99 tệ nhất 0,29 · 0,19 · 0,10 · 0,046 khẩu — chỉ 0,10 cách xa ngưỡng thấy "
             "0,25 mà vẫn giữ chi tiết 0,919 (thanh cũ 0,854).",
        label_en="Local tone: region radius",
        help_en="How large an area Regional Highlights/Shadows and the five tone bands treat as "
                "'one patch'. Large gives a whole face the same lift (keeps its volume); small "
                "tends towards per-pixel adjustment. A FRACTION OF IMAGE SIZE, not pixels: the "
                "preview and the export read the same regions."))
    color_tcb_eps: float = field(default=2.0, metadata=K(
        "Tông cục bộ: độ bám biên", 0.05, 4.0, step=0.05, unit="khẩu²", group="Màu",
        help="Ngưỡng phương sai (khẩu²) của guided filter đọc độ sáng nền. Nhỏ: nền bám mọi biên — "
             "mảng có vân cũng bị chỉnh từng pixel, mất khối. Lớn: nền mượt qua cả biên tóc–phông "
             "— sinh quầng sáng/tối ôm chủ thể.",
        label_en="Local tone: edge hold",
        help_en="Variance threshold (stops²) of the guided filter that reads the surround "
                "brightness. Small: the surround follows every edge — textured areas get "
                "per-pixel treatment and lose volume. Large: it smooths across hair-to-backdrop "
                "edges — a bright/dark halo hugs the subject."))
    color_toneeq_range: float = field(default=2.0, metadata=K(
        "Cân tông: tầm mỗi thanh", 0.5, 3.0, step=0.1, unit="khẩu", group="Màu",
        help="Một thanh cân tông kéo hết ±100 thì dải của nó sáng/tối thêm bấy nhiêu khẩu. "
             "Mọi thanh cùng đặt một mức thì cả ảnh đổi đúng bấy nhiêu, như thanh Phơi sáng.",
        label_en="Tone equalizer: range per band",
        help_en="How many stops one tone band gains or loses at ±100. Setting every band to the "
                "same value shifts the whole photo by exactly that much, like Exposure."))
    color_white_range: float = field(default=0.35, metadata=K(
        "White: tầm dịch điểm trắng", 0.1, 0.6, step=0.05, group="Màu",
        help="Thanh White ở mức tối đa kéo điểm trắng xuống bao nhiêu. Lớn quá là cháy rất nhanh.",
        label_en="White: white-point shift range",
        help_en="How far the White slider at maximum moves the white point down. Too large and "
                "highlights clip very fast."))
    color_black_range: float = field(default=0.12, metadata=K(
        "Black: tầm dịch điểm đen", 0.02, 0.3, step=0.01, group="Màu",
        help="Nhỏ hơn hẳn tầm của White vì mắt cực nhạy với vùng tối bị nghẽn.",
        label_en="Black: black-point shift range",
        help_en="Much smaller than the White range because the eye is extremely sensitive to "
                "crushed shadows."))
    color_contrast_slope: float = field(default=0.5, metadata=K(
        "Contrast: độ dốc", 0.2, 1.0, step=0.05, group="Màu",
        help="Nhân độ dốc đường cong trong không gian log. 0.5 nghĩa là thanh kéo hết cỡ cho "
             "độ dốc 1.5× — mạnh nhưng chưa bết hai đầu.",
        label_en="Contrast: slope",
        help_en="Multiplies the tone-curve slope in log space. 0.5 means the slider at full throw "
                "gives a 1.5× slope — strong, but not yet crushing both ends."))
    color_texture_radius: float = field(default=0.0025, metadata=K(
        "Texture: bán kính", 0.0005, 0.01, step=0.0005, unit="×cạnh dài", group="Màu",
        help="Theo TỈ LỆ ẢNH, không theo pixel — đây là chốt giữ cho ảnh xuất giống ảnh duyệt. "
             "Nhỏ hơn Clarity khoảng mười lần: Texture là chi tiết, Clarity là khối.",
        label_en="Texture: radius",
        help_en="As a FRACTION OF IMAGE SIZE, not pixels — this is what keeps the export matching "
                "the preview. About ten times smaller than Clarity: Texture is fine detail, "
                "Clarity is form."))
    color_texture_strength: float = field(default=1.2, metadata=K(
        "Texture: biên độ", 0.3, 3.0, step=0.1, group="Màu",
        help="Chỉ tác động lên kênh L nên không đổi màu, đúng như cách Adobe tách Texture khỏi Clarity.",
        label_en="Texture: strength",
        help_en="Acts on the L channel only, so color never shifts — exactly how Adobe separates "
                "Texture from Clarity."))
    color_clarity_radius: float = field(default=0.03, metadata=K(
        "Clarity: bán kính", 0.005, 0.08, step=0.005, unit="×cạnh dài", group="Màu",
        help="Trung tần. Lớn quá thì thành quầng sáng quanh viền — vẻ 'HDR' rất dễ nhận ra.",
        label_en="Clarity: radius",
        help_en="Midrange frequencies. Too large and it turns into halos along edges — the very "
                "recognizable 'HDR' look."))
    color_clarity_strength: float = field(default=0.9, metadata=K(
        "Clarity: biên độ", 0.2, 2.0, step=0.1, group="Màu",
        help="Thấp hơn Texture vì bán kính lớn hơn nhiều nên cùng một con số sẽ mạnh hơn hẳn.",
        label_en="Clarity: strength",
        help_en="Lower than Texture because the much larger radius makes the same number hit far "
                "harder."))
    color_clarity_falloff: float = field(default=32.0, metadata=K(
        "Clarity: bề rộng vùng trung gian", 15.0, 60.0, step=1.0, unit="L*", group="Màu",
        help="Bề rộng chuông quanh L*=50. Hẹp thì Clarity chỉ ăn vào trung gian; rộng thì lan "
             "ra vùng tối và bắt đầu đào rỗng chúng.",
        label_en="Clarity: midtone width",
        help_en="Width of the bell around L*=50. Narrow keeps Clarity confined to the midtones; "
                "wide lets it spread into the shadows and start hollowing them out."))
    color_dehaze_radius: float = field(default=0.02, metadata=K(
        "Dehaze: bán kính", 0.005, 0.06, step=0.005, unit="×cạnh dài", group="Màu",
        help="Bán kính guided filter khi ước lượng lớp mù. Guided chứ không Gaussian, để bản đồ "
             "mù bám theo viền vật thể thay vì tạo vành sáng quanh mép.",
        label_en="Dehaze: radius",
        help_en="Guided-filter radius for estimating the haze layer. Guided rather than Gaussian, "
                "so the haze map hugs object edges instead of forming bright rims around them."))
    color_dehaze_strength: float = field(default=0.9, metadata=K(
        "Dehaze: biên độ", 0.3, 1.0, step=0.05, group="Màu",
        help="Nhân với lớp mù đo được. Sát 1.0 thì cắt rất mạnh và vùng tối dễ bị nghẽn.",
        label_en="Dehaze: strength",
        help_en="Multiplied with the measured haze layer. Near 1.0 the cut is very aggressive and "
                "shadows tend to get crushed."))
    color_vibrance_strength: float = field(default=1.5, metadata=K(
        "Vibrance: biên độ", 0.5, 3.0, step=0.1, group="Màu",
        help="Chỉ tác động lên màu ĐANG NHẠT. Đó là toàn bộ khác biệt giữa Vibrance và Saturation.",
        label_en="Vibrance: strength",
        help_en="Acts only on colors that are CURRENTLY MUTED. That is the entire difference "
                "between Vibrance and Saturation."))
    color_skin_protect: float = field(default=0.7, metadata=K(
        "Vibrance: mức chừa tông da", 0.0, 1.0, step=0.05, group="Màu",
        help="Giảm tác động của Vibrance lên dải cam-đỏ. Để 0 là da sẽ rực lên theo — dấu hiệu "
             "kinh điển của ảnh chỉnh quá tay.",
        label_en="Vibrance: skin-tone protection",
        help_en="Reduces Vibrance's effect on the orange-red range. At 0, skin flares up along "
                "with everything else — the classic sign of an over-edited photo."))
    # HM-RT-06: 0 = thước `(r−b)/r` cũ, TRÙNG BIT; bảng hộp da là dữ liệu RawTherapee `SkinSat`
    # (GPL-3) làm mềm — xem `da_lab.py` (số đo ở đầu file ấy).
    color_skin_lab_mix: float = field(default=0.0, metadata=K(
        "Vibrance: nhận da theo Lab (0 = công thức cũ)", 0.0, 1.0, step=0.05, group="Màu",
        help="Cách Vibrance biết pixel nào là da để chừa ra. 0 là thước cũ «đỏ hơn lam bao nhiêu» — "
             "nhầm áo dài đỏ, váy cam, gỗ, hoa với da nên kéo Vibrance mà chúng đứng im. 1 là bộ nhận "
             "da theo độ sáng, sắc và độ rực trong Lab — màu rực nằm ngoài hộp da nên lên màu, da vẫn "
             "được chừa. Số ở giữa là trộn hai thước.",
        label_en="Vibrance: Lab skin detection (0 = old formula)",
        help_en="How Vibrance decides which pixels are skin to hold back. 0 is the old 'how much "
                "redder than blue' rule — it mistakes a red dress, orange clothing, wood and flowers "
                "for skin, so Vibrance leaves them flat. 1 is the Lab skin detector that looks at "
                "lightness, hue and chroma — strongly saturated colours fall outside the skin box and "
                "gain colour while skin is still held back. Values in between blend the two."))

    # NÚM NÀY KHÔNG ĐỔI THUẬT TOÁN, NÓ ĐỔI CHỖ TÍNH — và đó là lý do nó phải nằm ở đây chứ
    # không ở một bảng cấu hình thứ hai: Trung tâm cấu hình dựng hàng từ `schema()`, nên đây là
    # con đường DUY NHẤT đưa một công tắc tới màn hình mà không đẻ thêm một sổ nữa. Ai đọc nó:
    # `server/service.py` lúc boot và ngay sau `PUT /tuning`, qua đúng một hàm
    # `reshape.ap_lua_chon_gpu_mau` — xem khối chú thích ở đó để biết vì sao môi trường vẫn
    # thắng và vì sao phải ghi CẢ HAI cờ cùng lúc.
    # SỐ ĐỠ LƯNG (12/09, `bench/do_mau_gpu.py`, ảnh thật, memo tắt): khổ xem trước 1600 px
    # 109,35 → 53,79 ms (2,03×); lệch CPU↔GPU max 0,770/255 · mean 0,132/255.
    gpu_mau_xem_truoc: float = field(default=0.0, metadata=K(
        "Dùng GPU cho đoạn Camera Raw (0 = tắt)", 0.0, 1.0, step=1.0, group="Màu",
        help="Bật thì đoạn màu kiểu Camera Raw (Exposure, Contrast, Highlight/Shadow, Vibrance, "
             "Clarity…) chạy trên GPU Apple qua mlx: đo được 109 → 54 ms mỗi khung xem trước "
             "1600 px, tức kéo thanh trượt mượt gấp đôi. Giá phải trả, nói thẳng: đường GPU "
             "KHÔNG trùng từng bit với đường CPU (lệch tối đa 0,77 trên thang 255 — dưới ngưỡng "
             "mắt thấy nhưng khác 0), nên cùng một ảnh cùng một preset xuất trên máy Mac có GPU "
             "và trên máy khác sẽ ra hai file không giống hệt nhau. Bật cho cả xem trước lẫn "
             "xuất cùng lúc — cố ý, để không bao giờ có chuyện duyệt một đằng nhận một nẻo. "
             "Máy Windows/Intel hay máy không có mlx: bật cũng không đổi gì, engine lặng lẽ "
             "chạy CPU. Biến môi trường RETOUCH_GPU/RETOUCH_GPU_MAU (nếu ai đặt) vẫn thắng núm "
             "này.",
        label_en="Use the GPU for the Camera Raw stage (0 = off)",
        help_en="When on, the Camera Raw-style colour stage (Exposure, Contrast, Highlights/"
                "Shadows, Vibrance, Clarity…) runs on the Apple GPU through mlx: measured 109 → "
                "54 ms per 1600 px preview frame, i.e. twice as smooth while dragging a slider. "
                "The price, stated plainly: the GPU path is NOT bit-identical to the CPU one "
                "(up to 0.77 of a 255 step — below the visible threshold, but not zero), so the "
                "same photo with the same preset exported on a Mac with a GPU and on another "
                "machine will not produce byte-identical files. It opens preview AND export "
                "together — deliberately, so what you approve is never different from what you "
                "get. On Windows/Intel or any machine without mlx, turning it on changes "
                "nothing: the engine quietly stays on the CPU. The RETOUCH_GPU/RETOUCH_GPU_MAU "
                "environment variables, if set, still win over this knob."))

    warp_fade_in: float = field(default=0.35, metadata=K(
        "Warp: bắt đầu chắn ngoài viền mặt", 0.0, 1.5, step=0.05, unit="ipd", group="Bóp mặt",
        help="Đo từ VIỀN MẶT ra ngoài, không phải từ tâm mặt. Trong khoảng này biến dạng còn "
             "nguyên biên độ — cần thiết vì gọt hàm phải lấy mẫu từ phía ngoài viền hiện tại. "
             "Đặt 0 là cắt ngay tại viền và đường hàm sẽ bị bậc.",
        label_en="Warp: falloff start beyond face outline",
        help_en="Measured OUTWARD FROM THE FACE OUTLINE, not from the face center. Within this "
                "band the warp keeps full amplitude — necessary because jaw slimming has to "
                "sample from outside the current outline. Set 0 and it cuts off right at the "
                "outline, leaving a stair-step in the jawline."))
    warp_fade_out: float = field(default=0.75, metadata=K(
        "Warp: chắn hoàn toàn ngoài viền mặt", 0.2, 3.0, step=0.05, unit="ipd", group="Bóp mặt",
        help="Ngoài mốc này dịch chuyển bằng đúng 0. Bàn tay hay vật cầm gần mặt đo được nằm "
             "0.23–1.57 IPD ngoài viền (trung vị 0.91), nên 0.75 ghim được phần lớn. Nới rộng "
             "thì tóc và tai biến dạng theo; siết lại thì đường hàm mất biên độ.",
        label_en="Warp: falloff end beyond face outline",
        help_en="Beyond this point displacement is exactly 0. Hands and objects held near the "
                "face measured 0.23–1.57 IPD outside the outline (median 0.91), so 0.75 pins most "
                "of them. Widen it and hair and ears warp along; tighten it and the jawline loses "
                "amplitude."))

    forehead_reach: float = field(default=0.85, metadata=K(
        "Trán: nới lên trên oval", 0.0, 1.6, step=0.05, unit="ipd", group="Mask",
        help="Face mesh dừng ở chân tóc THẤP chứ không phải chân tóc thật. Đo trên bốn ảnh mẫu: "
             "mask dừng ở 0.44–0.50 IPD trên chân mày còn da chạy tới 0.83–0.98 — thiếu 414–660 px "
             "ở kích thước xuất, và mắt đọc dải thiếu đó ra thành một đường kẻ ngang trán. Đặt 0 "
             "là tắt hẳn phần nới. Nới quá tay thì bắt sang tóc, nhưng bộ lọc màu bên dưới mới là "
             "thứ quyết định, không phải con số này.",
        label_en="Forehead: extend above oval",
        help_en="The face mesh stops at a LOW hairline, not the real one. Measured on the four "
                "sample photos: the mask stops 0.44–0.50 IPD above the brows while skin runs to "
                "0.83–0.98 — 414–660 px short at export size, and the eye reads that missing band "
                "as a line ruled across the forehead. 0 disables the extension entirely. "
                "Overreach grabs into the hair, but the color filter below is what actually "
                "decides, not this number."))
    forehead_tol: float = field(default=2.2, metadata=K(
        "Trán: độ rộng lọc màu da", 1.0, 4.0, step=0.1, unit="σ", group="Mask",
        help="Ngưỡng nhận là da, tính bằng bội độ tản màu ĐO ĐƯỢC của chính khuôn mặt này chứ "
             "không phải một màu định sẵn. Siết lại nếu tóc sáng màu bị bắt nhầm; nới ra nếu trán "
             "bị đổ bóng mạnh hoặc có tóc con phủ mà vẫn muốn phủ tới.",
        label_en="Forehead: skin-color filter width",
        help_en="Threshold for accepting a pixel as skin, in multiples of the MEASURED color "
                "spread of this very face, not a preset color. Tighten it if light-colored hair "
                "gets picked up by mistake; widen it if the forehead is heavily shadowed or "
                "covered by baby hairs you still want reached."))

    # ── Mask da ────────────────────────────────────────────────────────────────────────
    skin_feather: float = field(default=0.035, metadata=K(
        "Làm mềm biên mask da", 0.0, 0.15, unit="ipd", group="Mask",
        help="Mask cứng là nguyên nhân số một của viền lộ. Càng lớn càng mềm, nhưng quá lớn "
             "thì hiệu ứng tràn ra ngoài mặt.",
        label_en="Skin mask feather",
        help_en="A hard mask is the number-one cause of visible seams. Larger is softer, but too "
                "large lets the effect bleed outside the face."))
    skin_cb_range: tuple[float, float] = field(default=(77.0, 127.0), metadata=K(
        "Dải Cb của da", 60.0, 140.0, step=1.0, group="Mask",
        help="Ngưỡng lọc tông da trong YCrCb. Nới rộng nếu da rất sáng hoặc rất tối bị mask bỏ sót.",
        label_en="Skin Cb range",
        help_en="Skin-tone filter bounds in YCrCb. Widen if very light or very dark skin is being "
                "missed by the mask."))
    skin_cr_range: tuple[float, float] = field(default=(133.0, 173.0), metadata=K(
        "Dải Cr của da", 120.0, 190.0, step=1.0, group="Mask",
        help="Đi cùng dải Cb. Cr là trục đỏ-lục; da người tập trung hẹp ở đây bất kể sắc tộc, nên nới rộng thì bắt nhầm môi và phông ấm, siết lại thì mất vùng má ửng.",
        label_en="Skin Cr range",
        help_en="Goes with the Cb range. Cr is the red-green axis; human skin clusters narrowly "
                "here regardless of ethnicity, so widening catches lips and warm backdrops by "
                "mistake, while tightening loses flushed cheek areas."))
    protect_iris: float = field(default=1.15, metadata=K(
        "Bán kính bảo vệ mống mắt", 1.0, 1.6, unit="×", group="Mask",
        help="Nhân với bán kính mống mắt đo được. Vùng này miễn nhiễm với MỌI phép — con ngươi "
             "méo hoặc bị làm mịn là dấu hiệu lộ liễu nhất.",
        label_en="Iris protection radius",
        help_en="Multiplied by the measured iris radius. This zone is immune to EVERY operation — "
                "a warped or smoothed pupil is the most blatant giveaway of all."))

    # ── Frequency separation ───────────────────────────────────────────────────────────
    fs_radius: float = field(default=0.045, metadata=K(
        "Bán kính tách tần số", 0.01, 0.15, unit="ipd", group="Tách tần số",
        help="Ranh giới giữa 'màu da' và 'kết cấu da'. Nhỏ quá thì lỗ chân lông rơi xuống lớp "
             "low và bị làm mịn mất; lớn quá thì vết thâm ở lại lớp high và không xoá được.",
        label_en="Frequency separation radius",
        help_en="The boundary between 'skin color' and 'skin texture'. Too small and pores fall "
                "into the low layer and get smoothed away; too large and dark marks stay in the "
                "high layer and can't be removed."))
    fs_guided_eps: float = field(default=0.0016, metadata=K(
        "Eps của guided filter", 0.0001, 0.02, step=0.0001, group="Tách tần số",
        help="Càng nhỏ càng bám biên. Quá nhỏ thì không làm mịn được gì.",
        label_en="Guided filter epsilon",
        help_en="Smaller hugs edges tighter. Too small and nothing gets smoothed at all."))
    fs_high_keep: float = field(default=1.0, metadata=K(
        "Giữ lại lớp high-frequency", 0.5, 1.0, step=0.01, group="Tách tần số",
        help="1.0 = giữ nguyên 100% kết cấu da. KHÔNG BAO GIỜ để 0 — đó là toàn bộ khác biệt "
             "giữa app này và một app làm mờ.",
        label_en="High-frequency retention",
        help_en="1.0 = keep 100% of the skin texture. NEVER set 0 — that is the entire difference "
                "between this app and a blur app."))

    # ── Dò khuyết điểm ─────────────────────────────────────────────────────────────────
    dog_small: float = field(default=0.004, metadata=K(
        "DoG — sigma nhỏ", 0.001, 0.02, unit="ipd", group="Khuyết điểm",
        help="Cạnh dưới của dải tần chứa mụn.",
        label_en="DoG — small sigma",
        help_en="Lower edge of the frequency band that holds blemishes."))
    dog_large: float = field(default=0.014, metadata=K(
        "DoG — sigma lớn", 0.004, 0.05, unit="ipd", group="Khuyết điểm",
        help="Cạnh trên. Tỉ lệ large/small quyết định cỡ đốm bị bắt.",
        label_en="DoG — large sigma",
        help_en="Upper edge. The large/small ratio decides what spot size gets caught."))
    blob_min: float = field(default=0.008, metadata=K(
        "Đường kính đốm nhỏ nhất", 0.002, 0.04, unit="ipd", group="Khuyết điểm",
        help="Nhỏ hơn ngưỡng này coi là lỗ chân lông, không phải khuyết điểm. Hạ xuống là bắt đầu xoá mất kết cấu da — đúng thứ app này tồn tại để giữ.",
        label_en="Minimum spot diameter",
        help_en="Anything smaller counts as a pore, not a blemish. Lowering this starts erasing "
                "skin texture — the very thing this app exists to preserve."))
    blob_max: float = field(default=0.075, metadata=K(
        "Đường kính đốm lớn nhất", 0.02, 0.20, unit="ipd", group="Khuyết điểm",
        help="Lớn hơn ngưỡng này coi là bóng đổ hoặc đặc điểm khuôn mặt, không phải khuyết điểm.",
        label_en="Maximum spot diameter",
        help_en="Anything larger counts as a shadow or a facial feature, not a blemish."))
    blob_contrast: float = field(default=0.020, metadata=K(
        "Ngưỡng tương phản đốm", 0.004, 0.10, step=0.001, group="Khuyết điểm",
        help="Hạ xuống thì bắt được cả đốm mờ, nhưng bắt nhầm cả lỗ chân lông.",
        label_en="Spot contrast threshold",
        help_en="Lower it and faint spots get caught too — but so do pores, by mistake."))
    blob_roundness: float = field(default=0.45, metadata=K(
        "Độ tròn tối thiểu", 0.0, 0.9, step=0.01, group="Khuyết điểm",
        help="Lọc bỏ vệt dài — nếp nhăn và sợi tóc không phải mụn.",
        label_en="Minimum roundness",
        help_en="Filters out elongated streaks — wrinkles and stray hairs are not acne."))
    acne_a_bias: float = field(default=3.0, metadata=K(
        "Ngưỡng a* tách mụn / tàn nhang", 0.0, 12.0, step=0.5, group="Khuyết điểm",
        help="Mụn viêm đỏ có a* cao hơn da xung quanh; tàn nhang nâu melanin thì b* cao hơn. "
             "Đây chính là chỗ Evoto tách được thành hai thanh trượt riêng.",
        label_en="a* threshold: acne vs freckles",
        help_en="Inflamed red acne has higher a* than surrounding skin; brown melanin freckles "
                "have higher b*. This is exactly what lets Evoto split them into two separate "
                "sliders."))
    mole_darkness: float = field(default=0.13, metadata=K(
        "Ngưỡng tối của nốt ruồi", 0.04, 0.35, step=0.01, group="Khuyết điểm",
        help="Tối hơn ngưỡng này thì coi là nốt ruồi, và nốt ruồi MẶC ĐỊNH được giữ lại.",
        label_en="Mole darkness threshold",
        help_en="Darker than this counts as a mole, and moles are KEPT by default."))
    inpaint_pad: float = field(default=1.9, metadata=K(
        "Nới vùng vá", 1.2, 3.0, step=0.05, unit="×", group="Khuyết điểm",
        help="Nhân với bán kính đốm. Vá sát quá thì còn viền quầng.",
        label_en="Patch padding",
        help_en="Multiplied by the spot radius. Patch too tight and a halo rim remains."))

    # ── Nếp nhăn ───────────────────────────────────────────────────────────────────────
    wrinkle_scales: tuple[float, ...] = field(default=(0.004, 0.007, 0.011), metadata=K(
        "Các tầng Frangi", 0.001, 0.03, unit="ipd", group="Nếp nhăn",
        help="Frangi vesselness vốn để dò mạch máu — nếp nhăn cùng dạng 'đường tối thuôn dài'. "
             "Nhiều tầng để bắt được cả nếp mảnh lẫn nếp sâu.",
        label_en="Frangi scales",
        help_en="Frangi vesselness was built to find blood vessels — wrinkles share the same "
                "'dark elongated line' shape. Multiple scales catch both fine lines and deep "
                "folds."))
    wrinkle_beta: float = field(default=0.5, metadata=K(
        "Frangi beta", 0.1, 2.0, step=0.05, group="Nếp nhăn",
        help="Độ nhạy với hình dạng dải. Thấp thì chỉ bắt đường thật thẳng.",
        label_en="Frangi beta",
        help_en="Sensitivity to ridge-like shape. Low catches only decidedly straight lines."))
    wrinkle_gamma: float = field(default=0.06, metadata=K(
        "Frangi gamma", 0.005, 0.30, step=0.005, group="Nếp nhăn",
        help="Ngưỡng tương phản. Cao thì bỏ qua nếp mờ.",
        label_en="Frangi gamma",
        help_en="Contrast threshold. High skips faint wrinkles."))
    wrinkle_max_reduce: float = field(default=0.95, metadata=K(
        "Mức giảm tối đa", 0.3, 1.0, step=0.05, group="Nếp nhăn",
        help="0.80 → 0.95 (08/08/2026, chiến dịch Evoto): trần cũ nói «đừng xoá sạch người "
             "70 tuổi», nhưng đo Evoto trên mặt già thật thì residual rãnh của HỌ ở mức 100 "
             "là 0.30–0.72 — chuẩn thị trường mạnh tay hơn trần 0.80 cho phép. 0.95 vẫn chừa "
             "5% biên độ dải trung trong rãnh (không bao giờ trừ sạch); mức nhẹ tay giờ nằm "
             "ở thanh trượt, không nằm ở trần.",
        label_en="Maximum reduction",
        help_en="0.80 -> 0.95 (2026-08-08, Evoto campaign): the old cap said 'never wipe a "
                "70-year-old clean', but measured on a truly aged face Evoto's own groove "
                "residual at level 100 is 0.30-0.72 — the market standard is stronger than a "
                "0.80 cap allows. 0.95 still keeps 5% of the mid-band inside the groove; "
                "gentleness now lives in the slider, not in the cap."))

    # ── Dodge & Burn ───────────────────────────────────────────────────────────────────
    even_radius: float = field(default=0.11, metadata=K(
        "Bán kính làm đều sắc độ", 0.03, 0.30, unit="ipd", group="Dodge & Burn",
        help="Bán kính lớn để bắt mảng loang, không phải chi tiết.",
        label_en="Tone-evening radius",
        help_en="Large radius so it catches blotchy patches, not detail."))
    sculpt_contour_gain: float = field(default=0.16, metadata=K(
        "Cường độ tạo khối viền", 0.0, 0.5, step=0.01, group="Dodge & Burn",
        help="Làm tối dọc hàm và cánh mũi. Đây là thứ khiến ảnh trông 'đắt tiền'.",
        label_en="Contour sculpting strength",
        help_en="Darkens along the jaw and nose sides. This is what makes a photo look "
                "'expensive'."))
    sculpt_feature_gain: float = field(default=0.13, metadata=K(
        "Cường độ tạo khối chi tiết", 0.0, 0.5, step=0.01, group="Dodge & Burn",
        help="Làm sáng vùng T và tam giác dưới mắt.",
        label_en="Feature sculpting strength",
        help_en="Brightens the T-zone and the triangles under the eyes."))

    # ── Bóng dầu & tông da ─────────────────────────────────────────────────────────────
    shine_max: float = field(default=0.85, metadata=K(
        "Mức giảm bóng dầu tối đa", 0.3, 1.0, step=0.05, group="Tông da",
        help="Chặn ở 0.85 — xoá sạch bóng thì mặt bệt như tượng, mất hết cảm giác da thật.",
        label_en="Max shine reduction",
        help_en="Capped at 0.85 — remove shine completely and the face goes flat as a statue, "
                "with no feel of real skin left."))
    shine_threshold: float = field(default=0.72, metadata=K(
        "Sàn tuyệt đối của bóng dầu", 0.5, 0.95, step=0.01, group="Tông da",
        help="SÀN, KHÔNG PHẢI ĐIỂM LÀM VIỆC. Điểm làm việc thật do `shine_base_pct` tính ra từ "
             "chính vùng da của ảnh đó; núm này chỉ chặn không cho ngưỡng thích nghi tụt xuống "
             "vùng tối. Đo trên bốn ảnh studio: trung vị độ sáng da đã là 0.86, nên dùng con số "
             "này làm ngưỡng tuyệt đối sẽ nhận nhầm 34–42% diện tích da là bóng dầu.",
        label_en="Shine absolute floor",
        help_en="A FLOOR, NOT the operating point. The real operating point is computed by "
                "`shine_base_pct` from the image's own skin; this knob only stops the adaptive "
                "threshold from sinking into the dark range. Measured on four studio photos: "
                "median skin brightness was already 0.86, so using this number as an absolute "
                "threshold would misread 34–42% of the skin area as shine."))
    shine_radius: float = field(default=0.050, metadata=K(
        "Bán kính dò bóng dầu", 0.02, 0.15, step=0.005, unit="ipd", group="Tông da",
        help="Bán kính tách lớp low-frequency trước khi dò. Bóng dầu là mảng sáng CỠ LỚN nên "
             "phải dò trên lớp low, nếu không từng lỗ chân lông bắt sáng và từng sợi tóc cũng "
             "bị tính là bóng. Ở mép dưới của khoảng (0.02 ipd ≈ 3.6px trên proxy IPD 182) thì "
             "lớp 'nền' bám sát từng chi tiết nhỏ và phép dò mất đúng tính chất đó.",
        label_en="Shine detection radius",
        help_en="Radius of the low-frequency layer extracted before detection. Oil shine is a "
                "LARGE-SCALE bright patch, so detection must run on the low layer — otherwise "
                "every light-catching pore and every hair strand counts as shine too. At the "
                "range's lower edge (0.02 ipd ≈ 3.6px on an IPD-182 proxy) the 'base' layer "
                "clings to every small detail and the detector loses exactly that property."))
    shine_base_pct: float = field(default=60.0, metadata=K(
        "Phân vị mức da khuếch tán", 30.0, 90.0, step=1.0, unit="%", group="Tông da",
        help="Phân vị độ sáng vùng da được coi là mức 'da khuếch tán'; bóng dầu là phần vượt "
             "LÊN TRÊN mức đó. Đây là chỗ ngưỡng trở nên thích nghi với từng ảnh thay vì đúng "
             "với đúng một mức phơi sáng. Hạ xuống là coi ngày càng nhiều da là bóng; đẩy lên "
             "gần 90 là chỉ còn vài điểm sáng nhất trên sống mũi được tính.",
        label_en="Diffuse-skin percentile",
        help_en="Skin-brightness percentile taken as the 'diffuse skin' level; shine is whatever "
                "rises ABOVE it. This is what makes the threshold adapt to each image instead of "
                "being right for exactly one exposure. Lower it and ever more skin counts as "
                "shine; push it toward 90 and only the few brightest points on the nose bridge "
                "still qualify."))
    shine_span: float = field(default=10.0, metadata=K(
        "Bề rộng dải nhận bóng dầu", 2.0, 30.0, step=0.5, unit="L*", group="Tông da",
        help="Vượt mức nền bao nhiêu L* thì tính là bóng dầu hoàn toàn — tức ĐỘ MỀM của phép "
             "dò. Hẹp quá thì quanh mỗi đốm bóng có một viền nhìn thấy được, vì mắt người cực "
             "nhạy với đạo hàm đứt quãng trên bề mặt trơn. Rộng quá thì cả vùng má hứng sáng "
             "cũng bị nén xuống theo.",
        label_en="Shine ramp width",
        help_en="How many L* above the base level counts as full shine — i.e. the SOFTNESS of the "
                "detection. Too narrow and every shine patch gets a visible rim, because the eye "
                "is acutely sensitive to derivative breaks on a smooth surface. Too wide and "
                "light-catching cheek areas get compressed down along with it."))
    shine_sat_lo: float = field(default=0.72, metadata=K(
        "Bão hoà: mức tính đủ là bóng", 0.3, 1.0, step=0.01, unit="×", group="Tông da",
        help="Nhân với trung vị bão hoà của CHÍNH vùng da đó. Dưới mức này là phản xạ gương "
             "thuần: ánh sáng nguồn dội lại từ màng dầu chưa đi qua lớp melanin nên nhạt màu. "
             "Đây mới là điều kiện phân biệt thật giữa 'da bóng dầu' và 'da được chiếu sáng "
             "mạnh' — bỏ nó đi thì mọi gò má hứng sáng đều bị hạ và khuôn mặt mất hết khối.",
        label_en="Saturation: full-shine level",
        help_en="Multiplied by the saturation median of THAT skin region itself. Below this level "
                "it is pure specular reflection: source light bounced off the oil film without "
                "passing through the melanin layer, hence desaturated. This is the real condition "
                "separating 'oily skin' from 'strongly lit skin' — drop it and every "
                "light-catching cheekbone gets pulled down and the face loses all its form."))
    shine_sat_hi: float = field(default=1.02, metadata=K(
        "Bão hoà: mức hết tính là bóng", 0.6, 1.5, step=0.01, unit="×", group="Tông da",
        help="Trên mức này là màu da khuếch tán bình thường, tính 0% bóng dầu. Đặt hơi TRÊN 1.0 "
             "chứ không đúng 1.0: mốc so sánh là trung vị, tức mức của da bình thường, nên cửa "
             "phải mở qua khỏi nó một chút mới không cắt mất nửa phân bố.",
        label_en="Saturation: zero-shine level",
        help_en="Above this level it is normal diffuse skin color, counted as 0% shine. Set "
                "slightly ABOVE 1.0 rather than exactly 1.0: the reference is the median — the "
                "level of normal skin — so the gate must open a little past it or half the "
                "distribution gets cut off."))
    shine_chroma_restore: float = field(default=0.40, metadata=K(
        "Trả màu cho vùng vừa hạ bóng", 0.0, 1.0, step=0.05, group="Tông da",
        help="Bóng dầu làm BẠC màu da. Hạ sáng mà không trả màu là để lại một mảng xám giữa "
             "khuôn mặt hồng, trông giả hơn cả vết bóng ban đầu. Tỉ lệ kéo a*/b* về trung vị "
             "da, chỉ trong vùng bóng. Để 1.0 là ép cả vùng về đúng một màu, mất chuyển sắc.",
        label_en="Chroma restore after de-shine",
        help_en="Shine WASHES OUT skin color. Darkening without restoring color leaves a gray "
                "patch in the middle of a pink face — faker-looking than the original shine. The "
                "ratio pulling a*/b* toward the skin median, inside the shine region only. At 1.0 "
                "the whole region is forced to one single color and the gradation is lost."))
    shine_field_smooth: float = field(default=0.35, metadata=K(
        "Làm mượt trường nén bóng dầu", 0.0, 1.0, step=0.05, unit="×", group="Tông da",
        help="Nhân với `shine_radius`. Guided filter bám biên rất tốt cho việc DÒ, nhưng chính "
             "vì bám biên mà đầu ra của nó còn chứa tần số cao dọc cạnh mũi — trừ thẳng cái đó "
             "đi là bào mất kết cấu ở đúng chỗ vừa xử lý. Đo trên bốn ảnh: bỏ bước này thì biên "
             "độ high-frequency trong vùng bóng tụt 15–25% ở slider 100. Để 0 là tắt hẳn.",
        label_en="Shine suppression field smoothing",
        help_en="Multiplied by `shine_radius`. The guided filter's edge-hugging is excellent for "
                "DETECTION, but that same edge-hugging leaves high frequencies in its output "
                "along the nose edge — subtract that directly and you shave texture off exactly "
                "where you just worked. Measured on four photos: skipping this step drops "
                "high-frequency amplitude in the shine region by 15–25% at slider 100. 0 turns it "
                "off entirely."))
    unify_strength: float = field(default=0.55, metadata=K(
        "Mức kéo tông về trung vị", 0.1, 1.0, step=0.05, group="Tông da",
        help="Kéo mỗi pixel về trung vị màu của vùng da. 1.0 là làm phẳng hoàn toàn — mất luôn má ửng tự nhiên và ranh giới sáng tối của khuôn mặt.",
        label_en="Pull-to-median strength",
        help_en="Pulls each pixel toward the skin region's color median. 1.0 flattens completely "
                "— natural cheek flush and the face's light-shade boundaries go with it."))
    unify_sample_pct: float = field(default=50.0, metadata=K(
        "Phân vị tông da đích của Unify", 20.0, 80.0, step=1.0, unit="%", group="Tông da",
        help="Phân vị a*/b* lấy làm 'tông da đích'. 50 = trung vị, và phải là trung vị chứ "
             "không phải trung bình: một vết ửng đỏ lớn kéo lệch trung bình rồi kéo cả khuôn "
             "mặt theo nó, trung vị thì miễn nhiễm. Hạ xuống là kéo da về phía tông nhạt nhất, "
             "đẩy lên là về phía đậm nhất — cả hai đều làm mặt lệch màu so với cổ và tay.",
        label_en="Unify target-tone percentile",
        help_en="The a*/b* percentile taken as the 'target skin tone'. 50 = the median, and it "
                "must be the median rather than the mean: one large red flush skews the mean and "
                "drags the whole face with it, while the median is immune. Lower it and skin is "
                "pulled toward the palest tone, raise it and toward the deepest — either way the "
                "face drifts off-color from the neck and hands."))
    tone_temp_gain: float = field(default=9.0, metadata=K(
        "Biên độ Temperature của da", 0.0, 25.0, step=0.5, unit="b*", group="Tông da",
        help="Dịch b* khi thanh Temperature ở ±100; ấm = b* dương (ngả vàng). CHỈ trong mask "
             "da — chỉnh nhiệt màu cả ảnh là việc của nhóm Màu, vốn chạy ở linear trước toàn bộ "
             "pipeline chân dung. Đẩy cao là da tách hẳn khỏi màu cổ, tai và tay.",
        label_en="Skin Temperature gain",
        help_en="b* shift when the Temperature slider is at ±100; warm = positive b* (toward "
                "yellow). Inside the skin mask ONLY — whole-image temperature belongs to the "
                "Color group, which runs in linear before the entire portrait pipeline. Push it "
                "high and the skin splits away from the color of the neck, ears and hands."))
    tone_tint_gain: float = field(default=7.0, metadata=K(
        "Biên độ Tint của da", 0.0, 20.0, step=0.5, unit="a*", group="Tông da",
        help="Dịch a* khi thanh Tint ở ±100; dương = ngả hồng-tím. Đặt thấp hơn biên độ "
             "Temperature vì mắt người bắt sắc hồng-lục sai trên da nhanh hơn hẳn sắc vàng-lam: "
             "da ngả vàng còn đọc được là ánh đèn, da ngả lục thì đọc ngay ra là ảnh hỏng.",
        label_en="Skin Tint gain",
        help_en="a* shift when the Tint slider is at ±100; positive = toward magenta-pink. Set "
                "below the Temperature gain because the eye catches a wrong pink-green cast on "
                "skin far faster than a yellow-blue one: yellowish skin can still read as lamp "
                "light, greenish skin instantly reads as a broken photo."))
    radiance_gain: float = field(default=10.0, metadata=K(
        "Biên độ Radiance", 0.0, 25.0, step=0.5, unit="L*", group="Tông da",
        help="Nâng L* vùng tối khi thanh Radiance ở 100. Đây là phép nâng CÓ CHỌN LỌC theo độ "
             "sáng, nên đẩy quá tay thì vùng tối của khuôn mặt sáng ngang vùng sáng và khối "
             "mất hẳn — kết quả đọc ra là ảnh bị 'kéo shadow', không phải da rạng rỡ.",
        label_en="Radiance gain",
        help_en="L* lift of dark areas when the Radiance slider is at 100. The lift is "
                "brightness-SELECTIVE, so overdo it and the dark side of the face catches up with "
                "the bright side and the form vanishes — the result reads as 'lifted shadows', "
                "not radiant skin."))
    radiance_lo: float = field(default=0.30, metadata=K(
        "Radiance: dưới mức này nâng đủ", 0.0, 0.7, step=0.01, group="Tông da",
        help="L* chuẩn hoá 0..1. Dưới mốc này được nâng đủ biên độ. Đẩy lên sát `radiance_hi` "
             "là dải chuyển tiếp hẹp lại và ranh giới nâng hiện thành một đường trên má.",
        label_en="Radiance: full lift below",
        help_en="Normalized L*, 0..1. Below this point the full lift applies. Push it up near "
                "`radiance_hi` and the transition band narrows until the lift boundary shows as a "
                "line across the cheek."))
    radiance_hi: float = field(default=0.85, metadata=K(
        "Radiance: trên mức này không nâng", 0.4, 1.0, step=0.01, group="Tông da",
        help="Trên mốc này không nâng nữa. Kéo sát 1.0 là nâng cả vùng sáng, tức cháy — và "
             "cháy là mất thông tin, không bước nào ở sau chữa lại được.",
        label_en="Radiance: no lift above",
        help_en="Above this point nothing is lifted. Drag it toward 1.0 and highlights get lifted "
                "too, i.e. clipped — and clipping destroys information no later step can bring "
                "back."))
    radiance_radius: float = field(default=0.060, metadata=K(
        "Bán kính lớp nền Radiance", 0.02, 0.20, step=0.005, unit="ipd", group="Tông da",
        help="Radiance đọc độ sáng trên lớp low-frequency ở bán kính này. Đọc trên ảnh đầy đủ "
             "là nâng cả nhiễu lẫn đáy lỗ chân lông, mà vùng tối đúng là nơi nhiễu lộ nhất — "
             "da sạn lên ngay ở chỗ vừa được 'làm rạng rỡ'.",
        label_en="Radiance base-layer radius",
        help_en="Radiance reads brightness on a low-frequency layer at this radius. Read the full "
                "image instead and you lift noise and pore floors too — and shadows are exactly "
                "where noise shows most, so skin turns gritty right where it was just 'made "
                "radiant'."))
    rosy_gain: float = field(default=8.0, metadata=K(
        "Biên độ Rosy ở gò má", 0.0, 20.0, step=0.5, unit="a*", group="Tông da",
        help="Thêm a* ở gò má khi thanh Rosy ở ±100, theo GRADIENT của mask gò má chứ không "
             "trong một vùng có biên. Chính vì mask tắt dần mềm ở rìa nên má ửng lên mà không "
             "có đường viền — má hồng có biên là má tô phấn hỏng, không phải má hồng.",
        label_en="Rosy gain on cheeks",
        help_en="a* added on the cheekbones when the Rosy slider is at ±100, following the cheek "
                "mask's GRADIENT rather than filling a bounded region. Because the mask fades out "
                "softly at its rim, the cheeks flush with no outline — a blush with an edge is "
                "botched powder, not a rosy cheek."))

    # ── Tông da: ĐỀU TÔNG THÂN + BÓNG DƯỚI CẰM (đợt 3, nối 01/08) ──────────────────────
    #
    # Tám núm dưới tầng hai thanh "Đều tông da thân" và "Cằm đôi". Chúng đã sống trong
    # `skintone.PENDING_KNOBS` từ lúc thuật toán ra đời; khai ở đây là `skintone._k()` tự đọc
    # giá trị của Control Center mà không phải sửa một dòng nào trong `skintone.py`.
    #
    # SỐ ĐO TRƯỚC KHI NÂNG (demo_train_1/19/33 @1000px, qua `pipeline.apply` thật) nằm ngay
    # trong `help` của từng núm. Một núm KHÔNG được nâng: `submental_radius` — vặn từ 0.020
    # tới 0.150 chỉ đổi 0–5 px, tức trong cả dải hợp lý nó không đổi ảnh. Nó ở lại làm hằng
    # nội bộ của `skintone.py`, và lý do ghi ngay tại đó.
    unify_body_strength: float = field(default=0.75, metadata=K(
        "Đều tông thân: mức kéo về màu mặt", 0.0, 1.0, step=0.05, unit="×", group="Tông da",
        help="Phần chênh sắc a*/b* giữa DA THÂN (cổ, vai, ngực) và KHUÔN MẶT được kéo lại khi "
             "thanh ở 100. Không để 1.0: kéo khít tuyệt đối là dán màu mặt lên cổ, mà cổ vốn "
             "LUÔN hơi khác mặt vì nó nằm trong bóng của cằm — hai vùng bằng nhau từng số là "
             "thứ người xem đọc ra ngay. Hạ về 0.30 đổi 29.394 px, max|Δ| 5.87/255 (ảnh 1).",
        label_en="Body tone: pull toward face colour",
        help_en="How much of the a*/b* gap between BODY skin (neck, shoulders, chest) and the "
                "FACE is closed at slider 100. Never 1.0: a perfect match pastes the face colour "
                "onto the neck, and the neck is ALWAYS slightly different because it sits in the "
                "chin's shadow — two regions matching digit for digit is something viewers spot "
                "instantly. Dropping to 0.30 changes 29,394 px, max|Δ| 5.87/255 (image 1)."))
    unify_body_cap: float = field(default=12.0, metadata=K(
        "Đều tông thân: trần dịch màu mỗi pixel", 2.0, 25.0, step=0.5, unit="a*/b*",
        group="Tông da",
        help="Trần MỀM cho phần a*/b* được dịch ở mỗi pixel. Mask da thân dựng bằng tông màu × "
             "model, và cả hai đều có thể liếm vào một mép áo hay một món tóc; trần này giữ cho "
             "chỗ đó chỉ nhích chứ không bị NHUỘM THÀNH MÀU DA. Hạ về 3.0 đổi 26.395 px, "
             "max|Δ| 5.97/255 — tức trần đang thật sự cắt, không phải một con số trang trí.",
        label_en="Body tone: per-pixel colour-shift ceiling",
        help_en="Soft ceiling on the a*/b* shift applied to each pixel. The body-skin mask is "
                "built from colour × model and either can lick onto a collar edge or a lock of "
                "hair; this ceiling keeps such places nudged rather than REPAINTED AS SKIN. "
                "Lowering it to 3.0 changes 26,395 px, max|Δ| 5.97/255 — the ceiling really does "
                "clip, it is not decoration."))
    unify_body_feather: float = field(default=0.10, metadata=K(
        "Đều tông thân: độ mềm biên", 0.02, 0.40, step=0.01, unit="ipd", group="Tông da",
        help="Làm mềm thêm biên mask da thân. Ranh giới cổ/cằm là chỗ hai mask (mặt và thân) "
             "gặp nhau; biên cứng ở đó vẽ ra MỘT ĐƯỜNG NGANG CỔ — thứ nhìn ra ngay trên ảnh "
             "chân dung. Nới lên 0.30 đổi 14.027 px, max|Δ| 2.66/255. Nới quá thì vùng sửa "
             "loang lên tận đường hàm và bắt đầu chồng lấn phần việc của các thanh trên mặt.",
        label_en="Body tone: edge softness",
        help_en="Extra feather on the body-skin mask. The neck/chin border is where the face and "
                "body masks meet; a hard edge there draws A HORIZONTAL LINE ACROSS THE NECK — "
                "immediately visible in a portrait. Widening to 0.30 changes 14,027 px, max|Δ| "
                "2.66/255. Too wide and the correction bleeds up to the jawline and starts "
                "overlapping what the face sliders do."))
    submental_max: float = field(default=0.70, metadata=K(
        "Cằm đôi: mức làm sáng vệt tối", 0.0, 1.0, step=0.05, unit="×", group="Tông da",
        help="Vế THỨ HAI của thanh Double Chin. Vế thứ nhất kéo đường viền dưới cằm lên (warp), "
             "nhưng cái người xem đọc ra là 'cằm đôi' KHÔNG phải đường viền mà là VỆT TỐI giữa "
             "cằm và cổ — kéo hình mà để nguyên vệt tối là bóp xong vẫn còn cằm đôi, chỉ nhỏ "
             "hơn. Không để 1.0: bù kín tuyệt đối là cổ phẳng lì không còn bóng, tức đầu bị dán "
             "lên thân. Hạ về 0.25 đổi 5.032 px, max|Δ| 2.70/255.",
        label_en="Double chin: shadow-lift strength",
        help_en="The SECOND half of the Double Chin slider. The first half pulls the under-chin "
                "contour up (warp), but what a viewer reads as 'double chin' is NOT the contour "
                "— it is the DARK BAND between chin and neck. Warp alone leaves the band, so the "
                "chin is merely a smaller double chin. Never 1.0: filling it completely leaves a "
                "shadowless flat neck, i.e. a head pasted onto a body. Dropping to 0.25 changes "
                "5,032 px, max|Δ| 2.70/255."))
    submental_cap: float = field(default=10.0, metadata=K(
        "Cằm đôi: trần nâng sáng mỗi pixel", 2.0, 20.0, step=0.5, unit="L*", group="Tông da",
        help="Trần MỀM của phần độ sáng được nâng ở mỗi pixel. Cổ áo, khuyên tai và tóc rủ "
             "xuống cổ tối hơn mức tham chiếu 20–40 L*; bù đủ cho chúng là VẼ MỘT MẢNG SÁNG đè "
             "lên áo và lên tóc. Hạ về 3.0 đổi 4.214 px, max|Δ| 2.73/255. Cùng công thức với "
             "`undereye_cap`.",
        label_en="Double chin: per-pixel lift ceiling",
        help_en="Soft ceiling on the brightness lift per pixel. Collars, earrings and hair "
                "falling on the neck are 20–40 L* darker than the reference; lifting them fully "
                "PAINTS A BRIGHT PATCH over clothing and hair. Lowering to 3.0 changes 4,214 px, "
                "max|Δ| 2.73/255. Same formula as `undereye_cap`."))
    submental_top: float = field(default=0.06, metadata=K(
        "Cằm đôi: mép trên vùng làm sáng", 0.0, 0.30, step=0.01, unit="ipd", group="Tông da",
        help="Vành TRÊN của vùng làm sáng, đo TỪ đáy viền mặt xuống. Bắt đầu ngay dưới cằm chứ "
             "không ngay tại cằm: mép cằm là phần việc của các thanh trên mặt, và làm sáng đè "
             "lên đó là hai bước đánh nhau. Hạ vùng xuống 0.20 đổi 4.096 px, max|Δ| 3.25/255.",
        label_en="Double chin: top edge of the lift zone",
        help_en="TOP edge of the lift zone, measured DOWN from the bottom of the face outline. "
                "It starts just below the chin, not at the chin: the chin edge belongs to the "
                "face sliders, and lifting over it makes two steps fight. Pushing it down to "
                "0.20 changes 4,096 px, max|Δ| 3.25/255."))
    submental_reach: float = field(default=0.42, metadata=K(
        "Cằm đôi: mép dưới vùng làm sáng", 0.10, 0.90, step=0.02, unit="ipd", group="Tông da",
        help="Vành DƯỚI, cũng đo từ đáy viền mặt. Bóng cằm đôi tắt trong khoảng này. Rộng hơn là "
             "bắt đầu làm sáng CẢ CÁI CỔ, và cổ sáng bằng mặt là dán đầu lên thân — đúng thứ "
             "`submental_max` được đặt dưới 1.0 để tránh. Thu về 0.22 đổi 4.973 px, "
             "max|Δ| 4.09/255.",
        label_en="Double chin: bottom edge of the lift zone",
        help_en="BOTTOM edge, also measured from the bottom of the face outline. The double-chin "
                "shadow dies out inside this span. Wider and you start brightening THE WHOLE "
                "NECK, and a neck as bright as the face is a head pasted onto a body — the very "
                "thing `submental_max` stays below 1.0 to avoid. Shrinking to 0.22 changes 4,973 "
                "px, max|Δ| 4.09/255."))
    submental_ref_pct: float = field(default=75.0, metadata=K(
        "Cằm đôi: phân vị làm mức đích", 50.0, 95.0, step=1.0, unit="%", group="Tông da",
        help="Phân vị độ sáng của CHÍNH vùng đó dùng làm mức đích. Cao (75) chứ không phải trung "
             "vị, vì quá nửa vùng ĐANG nằm trong bóng: lấy trung vị là lấy chính cái bóng làm "
             "đích và thanh trượt gần như không làm gì. Hạ về 55 đổi 4.437 px, max|Δ| 2.05/255 "
             "— đúng chiều 'thanh yếu đi'.",
        label_en="Double chin: target percentile",
        help_en="Brightness percentile OF THAT ZONE ITSELF used as the target. High (75) rather "
                "than the median, because more than half the zone IS the shadow: taking the "
                "median makes the shadow its own target and the slider barely does anything. "
                "Dropping to 55 changes 4,437 px, max|Δ| 2.05/255 — exactly the 'slider gets "
                "weaker' direction."))

    # ── Vùng dưới mắt: quầng thâm & bọng mắt ───────────────────────────────────────────
    #
    # Tách khỏi nhóm Tông da vì đây là hai phép trên HAI khuyết điểm khác bản chất, chạy trên
    # một vùng mà mọi thứ xung quanh đều là cấu trúc phải giữ: quầng thâm là khuyết điểm MÀU
    # (máu tĩnh mạch ánh qua da mỏng → b* âm), bọng mắt là khuyết điểm HÌNH KHỐI (túi mỡ nhô ra
    # tạo bóng đổ). Hốc mắt tối hơn gò má là GIẢI PHẪU, không phải khuyết điểm — nên cả hai
    # phép đều có trần, và trần ở đây quan trọng hơn ở bất cứ nhóm nào khác.
    undereye_max: float = field(default=0.85, metadata=K(
        "Mức xoá quầng thâm tối đa", 0.3, 1.0, step=0.05, group="Vùng dưới mắt",
        help="CHẶN CỨNG. Vùng dưới mắt tối hơn gò má trên MỌI khuôn mặt vì đó là hốc mắt. Kéo "
             "nó bằng đúng gò má là xoá mất hốc mắt và mặt trở nên phẳng như dán decal.",
        label_en="Max dark-circle removal",
        help_en="HARD CAP. The under-eye area is darker than the cheekbone on EVERY face, because "
                "it is the eye socket. Pull it level with the cheek and you erase the socket — "
                "the face goes flat as a stuck-on decal."))
    undereye_b_gain: float = field(default=1.00, metadata=K(
        "Bù b* của quầng thâm", 0.0, 1.5, step=0.05, group="Vùng dưới mắt",
        help="Quầng thâm ám xanh-tím nên b* ÂM so với gò má. Chỉ làm sáng mà không kéo b* lên "
             "là sai lầm kinh điển: ra một vệt XÁM sáng, trông giả hơn cả quầng ban đầu, vì "
             "mắt người đọc 'sáng mà không có sắc da' là 'đã bị chỉnh'. Đây là trục chính của "
             "phép này nên để nguyên 1.0 trừ khi có lý do rõ ràng.",
        label_en="Dark-circle b* compensation",
        help_en="Dark circles cast blue-violet, so their b* is NEGATIVE relative to the cheek. "
                "Brightening without raising b* is the classic mistake: you get a bright GRAY "
                "streak that looks faker than the original circle, because the eye reads 'bright "
                "but without skin color' as 'edited'. This is the main axis of the operation, so "
                "leave it at 1.0 unless you have a clear reason."))
    undereye_a_gain: float = field(default=0.45, metadata=K(
        "Bù a* của quầng thâm", 0.0, 1.5, step=0.05, group="Vùng dưới mắt",
        help="Yếu hơn b* CÓ CHỦ Ý: quầng tím có a* CAO còn quầng xanh có a* THẤP, nên kéo mạnh "
             "một chiều sẽ làm sai hẳn một trong hai loại. Chỉ nâng lên nếu studio của bạn gặp "
             "gần như duy nhất một loại quầng.",
        label_en="Dark-circle a* compensation",
        help_en="DELIBERATELY weaker than b*: violet circles have HIGH a* while blue circles have "
                "LOW a*, so pulling hard in one direction gets one of the two types badly wrong. "
                "Raise it only if your studio sees almost exclusively one type of circle."))
    undereye_l_floor: float = field(default=0.25, metadata=K(
        "Phần nâng sáng không cần sắc quầng", 0.0, 1.0, step=0.05, group="Vùng dưới mắt",
        help="Phần nâng sáng được phép chạy KHÔNG phụ thuộc vào lượng sắc lam-tím đo được. 0 "
             "nghĩa là chỉ nâng đúng chỗ có cast; 1 nghĩa là nâng đều cả vùng dưới mắt — và đó "
             "chính là kiểu 'dán một lớp sáng lên hốc mắt' cần tránh. Giữ thấp để hốc mắt còn "
             "khối; nâng lên nếu da đã đều màu sẵn mà vẫn muốn mở sáng vùng này. Phần bóng đổ "
             "của bọng đã có thanh Eye Bags lo, nên hai thanh trượt làm hai việc khác nhau.",
        label_en="Cast-independent lift share",
        help_en="The share of the brightening allowed to run INDEPENDENTLY of the measured "
                "blue-violet cast. 0 means lift only where there is cast; 1 means lift the whole "
                "under-eye evenly — which is exactly the 'paste a bright layer over the socket' "
                "look to avoid. Keep it low so the socket keeps its form; raise it if the skin is "
                "already even-toned and you still want this area opened up. Eye-bag shadows are "
                "the Eye Bags slider's job, so the two sliders do two different things."))
    undereye_cap: float = field(default=16.0, metadata=K(
        "Trần mềm phần L* được bù", 4.0, 30.0, step=0.5, unit="L*", group="Vùng dưới mắt",
        help="Quầng thâm tối hơn gò má chừng 4–8 L*. Chỗ nào tối hơn 16 L* thì đó là hàng mi, "
             "khoé mắt hoặc bóng sống mũi lọt vào rìa vùng, và bù đủ chỗ đó là VẼ hai mảng sáng "
             "đè lên cấu trúc con mắt. Đo trước khi có trần: sai lệch cực đại rò ra ngoài vùng "
             "lên tới 20.9 L*. Trần MỀM (bão hoà theo hàm mũ, đạo hàm liên tục) chứ không kẹp "
             "cứng — kẹp cứng để lại một đường gãy nhìn thấy được ngay giữa vùng dưới mắt.",
        label_en="Soft cap on L* compensation",
        help_en="Dark circles run about 4–8 L* darker than the cheekbone. Anything more than 16 "
                "L* darker is lashes, the eye corner, or nose-bridge shadow straying into the "
                "region's rim — and compensating those in full PAINTS two bright patches over the "
                "structure of the eye. Measured before the cap existed: peak error leaking "
                "outside the region reached 20.9 L*. A SOFT cap (exponential saturation, "
                "continuous derivative), not a hard clamp — a hard clamp leaves a visible kink "
                "right in the middle of the under-eye."))
    undereye_chroma_cap: float = field(default=9.0, metadata=K(
        "Trần mềm phần a*/b* được bù", 2.0, 20.0, step=0.5, unit="a*/b*", group="Vùng dưới mắt",
        help="Cùng lý do như trần L*, nhưng đặt CAO HƠN có chủ ý: quầng xanh nặng lệch b* tới "
             "10 đơn vị, trong khi thứ ta sợ bù nhầm — hàng mi, khoé mắt — lệch chủ yếu ở L* "
             "chứ không ở b*. Nới từ 6 lên 9 hạ sai lệch màu còn lại từ 7.75 xuống 7.11 dE "
             "trên bài thử quầng tổng hợp, đổi lấy 2.0→2.7 b* rò ra rìa.",
        label_en="Soft cap on a*/b* compensation",
        help_en="Same rationale as the L* cap, but DELIBERATELY set higher: heavy blue circles "
                "deviate up to 10 units in b*, while the things we fear miscompensating — lashes, "
                "eye corners — deviate mostly in L*, not b*. Loosening from 6 to 9 cut the "
                "residual color error from 7.75 to 7.11 dE on the synthetic dark-circle test, in "
                "exchange for 2.0→2.7 b* leaking at the rim."))
    eyebag_radius: float = field(default=0.090, metadata=K(
        "Bán kính trường sáng bọng mắt", 0.03, 0.20, step=0.005, unit="ipd",
        group="Vùng dưới mắt",
        help="Bọng mắt sửa bằng cách làm phẳng TRƯỜNG SÁNG tần số thấp, nên bán kính này quyết "
             "định bóng đổ rộng bao nhiêu thì còn được coi là bọng. Phải đủ lớn để trường đọc "
             "ra KHỐI chứ không ra nếp mi và hàng mi: ở mặc định, trên proxy IPD 182px thì nó "
             "là ~16px. Nhỏ quá là san phẳng luôn nếp mi dưới — không bước nào ở sau dựng lại "
             "được thứ đó.",
        label_en="Eye-bag light-field radius",
        help_en="Eye bags are fixed by flattening the low-frequency LIGHT FIELD, so this radius "
                "decides how wide a shadow still counts as a bag. It must be large enough for the "
                "field to read VOLUME rather than the lid crease and lashes: at default, on an "
                "IPD-182px proxy it is ~16px. Too small and it flattens the lower lid crease "
                "itself — nothing downstream can rebuild that."))
    eyebag_softness: float = field(default=0.55, metadata=K(
        "Độ mềm biên vùng bọng mắt", 0.1, 1.0, step=0.05, group="Vùng dưới mắt",
        help="Vùng dưới mắt được nới rộng khi xử lý bọng, để với tới nếp gấp của bọng vốn nằm "
             "THẤP HƠN ellipse quầng thâm. Nới rộng thì cũng chạm tới hàng mi và cánh mũi — đó "
             "chính là lý do `eyebag_cap` phải tồn tại.",
        label_en="Eye-bag region edge softness",
        help_en="The under-eye region is widened for bag processing, to reach the bag's fold, "
                "which sits LOWER than the dark-circle ellipse. Widening also reaches the lashes "
                "and the nose wing — which is exactly why `eyebag_cap` has to exist."))
    eyebag_cap: float = field(default=11.0, metadata=K(
        "Trần mềm phần bóng bọng mắt", 3.0, 25.0, step=0.5, unit="L*", group="Vùng dưới mắt",
        help="Bọng mắt là bóng NÔNG, thấp hơn trần của quầng thâm. Trần ở đây còn quan trọng "
             "hơn ở quầng thâm vì vùng đã nới rộng chạm tới hàng mi và cánh mũi: đo trước khi "
             "có trần, phép này nâng tới 20.9 L* ở đó.",
        label_en="Soft cap on eye-bag shadow",
        help_en="Eye bags are SHALLOW shadows, so this sits below the dark-circle cap. The cap "
                "matters even more here than for dark circles because the widened region touches "
                "the lashes and the nose wing: measured before the cap existed, this operation "
                "lifted up to 20.9 L* there."))
    eyebag_max: float = field(default=0.75, metadata=K(
        "Mức làm phẳng bọng mắt tối đa", 0.0, 1.0, step=0.05, group="Vùng dưới mắt",
        help="Bọng phẳng tuyệt đối là mất nếp mi dưới, và nếp mi dưới là một trong vài chi tiết "
             "nói cho mắt người biết đây là khuôn mặt thật chứ không phải hình vẽ.",
        label_en="Max eye-bag flattening",
        help_en="A perfectly flat bag means the lower lid crease is gone, and that crease is one "
                "of the few details telling the human eye this is a real face and not a painting."))

    # ── Makeup (đợt 1: son môi) ────────────────────────────────────────────────────────
    makeup_lip_feather: float = field(default=0.012, metadata=K(
        "Độ mềm biên son", 0.004, 0.05, step=0.001, unit="ipd", group="Makeup",
        help="Feather của mask son. 0.012 IPD là ĐÚNG con số mọi mask bộ phận của "
             "faceregions đang dùng — cùng một độ mềm thị giác ở proxy 1600px và ảnh xuất "
             "44MP, khác hẳn blur 7px cố định của repo tham khảo (lem 2.4–2.6/255 đo được ở "
             "vành 8px quanh môi). Biên cứng là son vẽ; biên mềm quá là son lem.",
        label_en="Lipstick edge softness",
        help_en="Feather of the lip mask. 0.012 IPD is EXACTLY what every faceregions part "
                "mask already uses — the same visual softness on a 1600px proxy and a 44MP "
                "export, unlike the reference repo's fixed 7px blur (measured 2.4–2.6/255 "
                "bleed in an 8px band around the lips). A hard edge reads as drawn-on; too "
                "soft reads as smudged."))
    makeup_lip_grow: float = field(default=0.0, metadata=K(
        "Nở/co biên son", -0.030, 0.030, step=0.002, unit="ipd", group="Makeup",
        help="Bù cho đa giác landmark: bảng đo faceparse.py cho thấy đa giác môi PHÌNH hơn "
             "môi thật (IoU 0.811, precision 0.971 — model bó sát hơn). Khi có model thì "
             "phép GIAO đã tự siết; núm này dành cho đường lùi đa giác thuần, hoặc khi chủ "
             "động muốn son tràn viền (overline) / thu lòng môi. Âm = co, dương = nở.",
        label_en="Lip edge grow/shrink",
        help_en="Compensates the landmark polygon: the faceparse.py measurements show the lip "
                "polygon OVERSHOOTS the true lip (IoU 0.811, precision 0.971 — the model hugs "
                "tighter). With the model present the intersection already tightens it; this "
                "knob serves the polygon-only fallback, or deliberate overlining / inner-lip "
                "looks. Negative = shrink, positive = grow."))
    makeup_lip_bleed: float = field(default=0.060, metadata=K(
        "Bề rộng vành lan viền son", 0.0, 0.100, step=0.005, unit="ipd", group="Makeup",
        help="Bề rộng dải son lan RA NGOÀI mép môi khi slider `edge_soft` = 100 (bề rộng "
             "thật = edge_soft/100 × núm này). Khác `makeup_lip_feather`: feather làm mềm "
             "biên TẠI CHỖ, núm này kéo dài một đuôi alpha ra ngoài mask lõi — son thật "
             "không dừng ở một đường. VÌ SAO 0.060 chứ không nhỏ hơn: feather 0.012 IPD đã "
             "chiếm sẵn ~1.5px đầu tiên, nên vành hẹp hơn ~0.02 IPD bị chính feather nuốt "
             "trọn — đo 31/07 với núm 0.030: `edge_soft` 35 KHÔNG đổi một pixel nào (mask "
             "y hệt lõi). Ở 0.060 thì mặc định 35 cho vành ~1.3 mm trên mặt người (IPD ≈ "
             "63 mm) — đúng cỡ 'lan nhẹ' — và trần 100 cho ~3.8 mm. Đây cũng là TRẦN AN "
             "TOÀN mà gate 3 dùng để chứng minh son không lan quá ra da: nới núm là nới "
             "đúng cái biên gate đang canh.",
        label_en="Lipstick edge bleed width",
        help_en="Width of the lipstick tail bleeding OUTSIDE the lip edge at `edge_soft` = "
                "100 (actual width = edge_soft/100 × this knob). Unlike "
                "`makeup_lip_feather`, which softens the boundary IN PLACE, this extends an "
                "alpha tail beyond the core mask — real lipstick does not stop at a line. "
                "WHY 0.060 and not less: the 0.012 IPD feather already owns the first ~1.5 "
                "px, so any tail narrower than about 0.02 IPD is swallowed whole — measured "
                "31/07 with the knob at 0.030, `edge_soft` 35 changed not a single pixel "
                "(mask identical to the core). At 0.060 the default 35 gives a roughly 1.3 "
                "mm tail on a human face (IPD about 63 mm) — the intended light bleed — and "
                "the 100 ceiling gives about 3.8 mm. It is also the SAFETY BOUND gate 3 "
                "uses to prove the lipstick never runs onto the skin: widening the knob "
                "widens exactly the boundary the gate watches."))
    makeup_max: float = field(default=0.80, metadata=K(
        "Trần cường độ 'tự nhiên'", 0.30, 1.00, step=0.05, group="Makeup",
        help="Alpha hiệu dụng khi slider makeup = 100 (spec D.19: 100 = son tint đậm chuyên "
             "nghiệp, không phải phủ đặc). Kéo a*/b* về màu son 80% là đậm rõ mà vân môi và "
             "sắc gốc vẫn thở được; 1.0 là phủ đặc sân khấu — chỉ mở khi studio thật sự cần.",
        label_en="'Natural' intensity ceiling",
        help_en="Effective alpha at makeup slider 100 (spec D.19: 100 = a professional deep "
                "tint, not full coverage). Pulling a*/b* 80% toward the lipstick color is "
                "clearly saturated while the lip's own texture and hue still breathe; 1.0 is "
                "stage-paint coverage — open it only when the studio truly needs it."))
    makeup_teeth_thresh: float = field(default=0.25, metadata=K(
        "Ngưỡng trừ răng", 0.05, 0.90, step=0.05, group="Makeup",
        help="Xác suất lớp TEETH (EasyPortrait) từ mức này trở lên bị loại HẲN khỏi mask son "
             "— áp SAU feather nên không có vành mềm nào rớt lên răng. Đây là tầng thứ hai "
             "của lưới an toàn (tầng một là trừ mouth_inner hình học); gate máy đòi Δ trên "
             "răng = 0 tuyệt đối (spec D.17). Hạ thấp là an toàn hơn nhưng cười hở lợi có "
             "thể hụt son sát mép trong.",
        label_en="Teeth subtraction threshold",
        help_en="TEETH-class probability (EasyPortrait) at or above this level is removed "
                "ENTIRELY from the lip mask — applied AFTER feathering, so no soft fringe "
                "ever lands on teeth. Second layer of the safety net (the first is the "
                "geometric mouth_inner subtraction); the machine gate demands Δ on teeth = 0 "
                "absolutely (spec D.17). Lower is safer, but a gummy smile may lose lipstick "
                "right at the inner edge."))
    # ── RĂNG (MK-02, 18/09) — bốn núm của «làm trắng răng tự nhiên»; xem `makeup.teeth_mask`/`_teeth`.
    makeup_teeth_conf: float = field(default=0.50, metadata=K(
        "Răng: độ tin cậy tối thiểu", 0.30, 0.90, step=0.05, group="Makeup",
        help="Xác suất lớp TEETH (EasyPortrait) từ mức này mới BẮT ĐẦU được làm trắng, đầy đủ ở "
             "+0.30. Phải cao hơn `makeup_teeth_thresh` (0.25, ngưỡng CẤM son): hai giá đỡ son và "
             "răng rời nhau theo cấu trúc. Hạ thấp là phủ kín răng ở khoé miệng hơn nhưng dễ bắt "
             "nhầm lưỡi/đốm bóng son; nâng cao thì răng trong bóng bị bỏ lại, lộ hai tông.",
        label_en="Teeth: minimum confidence",
        help_en="TEETH-class probability (EasyPortrait) at which whitening STARTS, reaching full "
                "weight at +0.30. Must stay above `makeup_teeth_thresh` (0.25, the lipstick "
                "exclusion): the lipstick and teeth supports are disjoint by construction. Lower "
                "covers teeth near the mouth corners better but may catch tongue or gloss "
                "highlights; higher leaves shadowed teeth behind, showing two tones."))
    makeup_teeth_min_area: float = field(default=0.0008, metadata=K(
        "Răng: diện tích lộ tối thiểu", 0.0, 0.030, step=0.0002, unit="ipd²", group="Makeup",
        help="Diện tích mặt nạ răng ĐÃ QUA cửa Lab (đơn vị IPD²) dưới mức này thì KHÔNG làm gì cả "
             "— miệng khép hoặc hé vài pixel là nhiễu phân vùng, làm sáng nó là làm sáng khe "
             "miệng. ĐO TRÊN MẢNH CẮT mặt mà pipeline thật chạy, KHÔNG trên khung đầy: cùng "
             "demo_train_25 ra 0.0055–0.0083 IPD² trên khung nhưng 0.0024–0.0040 trên mảnh, vì "
             "EasyPortrait chạy trên ảnh khác thì trả xác suất khác — và mảnh cắt mới là thứ "
             "quyết định. Số đo 18/09 qua `pipeline.apply` ở 900–2400 px: ca DƯƠNG nhỏ nhất "
             "demo_train_25 (nghiêng +29°) 0.0011–0.0018 · demo_train_15 0.019 · cười rộng 0.074; "
             "ca ÂM lớn nhất demo_train_1 0.00038, còn demo_train_19, Test Image00008 (môi hở khe "
             "tối) và 12/14 mặt FFHQ miệng khép ra ĐÚNG 0. Mặc định 0.0008 nằm giữa hai dải, lề "
             "1.4× mỗi phía. Mốc cũ 0.004 lấy nhầm từ số đo trên khung đầy nên công cụ CÂM hoàn "
             "toàn trên ca miệng hé nhỏ. 0 = tắt cửa này.",
        label_en="Teeth: minimum visible area",
        help_en="Teeth-mask area AFTER the Lab gate (in IPD² units) below which NOTHING is done — "
                "a closed or barely parted mouth yields a few noisy pixels, and brightening them "
                "brightens the mouth slit. MEASURED ON THE FACE CROP the real pipeline runs on, "
                "NOT on the full frame: the same demo_train_25 reads 0.0055–0.0083 IPD² on the "
                "frame but 0.0024–0.0040 on the crop, because EasyPortrait sees a different image "
                "and returns different probabilities — and the crop is what decides. Measured "
                "18/09 through `pipeline.apply` at 900–2400 px: smallest POSITIVE demo_train_25 "
                "(yaw +29°) 0.0011–0.0018 · demo_train_15 0.019 · wide smile 0.074; largest "
                "NEGATIVE demo_train_1 0.00038, while demo_train_19, Test Image00008 (parted lips "
                "over a dark gap) and 12 of 14 closed-mouth FFHQ faces give exactly 0. The 0.0008 "
                "default sits between the two bands with 1.4× margin either side. The old 0.004 "
                "was taken from a full-frame measurement, which left the tool completely MUTE on "
                "the small-open-mouth case. 0 disables this gate."))
    makeup_teeth_b_max: float = field(default=0.65, metadata=K(
        "Răng: trần giảm ố vàng", 0.20, 0.90, step=0.05, group="Makeup",
        help="Phần b* (sắc vàng) VƯỢT sàn trung tính bị lấy đi khi thanh «Giảm ố vàng» = 100. "
             "Sàn b* = +3 luôn được giữ nên răng không ngả xanh/xám. Răng thật trắng khoẻ vẫn "
             "có b* 6–12; 0.65 đưa răng ố b* 20–25 về 9–11. Gần 0.9 là trắng sứ, lộ chỉnh sửa.",
        label_en="Teeth: yellow-reduction ceiling",
        help_en="Share of b* (yellow) ABOVE the neutral floor removed at Yellow Reduction = 100. "
                "The b* = +3 floor is always kept, so teeth never turn blue or grey. Healthy "
                "white teeth still carry b* 6–12; 0.65 brings stained teeth at b* 20–25 down to "
                "9–11. Near 0.9 reads as porcelain — visibly edited."))
    makeup_teeth_l_max: float = field(default=8.0, metadata=K(
        "Răng: trần nâng sáng", 2.0, 16.0, step=0.5, unit="L*", group="Makeup",
        help="Mức CỘNG L* tối đa khi thanh «Độ sáng răng» = 100. Cộng (không nhân) nên kẽ răng và "
             "khối răng giữ nguyên tương phản; tiệm cận mềm về L* 99 để đốm bắt sáng không cháy. "
             "Trên ~12 răng sáng hơn lòng trắng mắt — dấu hiệu ảnh đã sửa mà ai cũng nhận ra.",
        label_en="Teeth: brightness ceiling",
        help_en="Maximum L* ADDED at Teeth Brightness = 100. Additive (not multiplicative), so "
                "tooth separation and shading keep their contrast; approaches L* 99 softly so "
                "speculars never burn. Above ~12 teeth become brighter than the eye whites — the "
                "edit everyone recognises."))
    # Bốn núm mascara — mặc định là ĐÚNG hằng số trong `mascara.py` (PENDING_KNOBS của nó);
    # module đọc qua `_k()` nên khai ở đây là nó tự dùng ngay, không sửa một dòng nào bên đó.
    mascara_gate: float = field(default=0.28, metadata=K(
        "Mascara: cổng bán kính mi", 0.10, 0.36, step=0.01, unit="eye_w", group="Makeup",
        help="Bán kính tính từ VÒNG MÍ mà mi được phép tồn tại — dùng cho CẢ dải 'chưa "
             "biết' của trimap lẫn cổng cứng sau model (hai lớp chặn lông mày). Trần cứng "
             "là khe mày→mí nhỏ nhất đo trên 108 mắt: 0.370 eye_w — thang dừng ở 0.36 vì "
             "nới quá số đó là mở cửa cho model EyelashNet chuốt luôn lông mày (nó chuốt "
             "thật: đo được 27.2% khối alpha là mày khi không chặn). 0.28 giữ ≥ 95.8% khối "
             "mi ở ca tệ nhất và còn dư 32% tới ngưỡng mày.",
        label_en="Mascara: lash radius gate",
        help_en="Radius from the EYELID RING inside which lashes may exist — used for BOTH "
                "the trimap's 'unknown' band and the hard gate after the model (the two "
                "brow guards). The hard ceiling is the smallest brow-to-lid gap measured "
                "over 108 eyes: 0.370 eye_w — the scale stops at 0.36 because going past "
                "it invites EyelashNet to coat the eyebrows too (it really does: 27.2% of "
                "the alpha mass is brow when unguarded). 0.28 keeps ≥ 95.8% of the lash "
                "mass in the worst case with a 32% margin to the brow line."))
    mascara_max: float = field(default=0.85, metadata=K(
        "Mascara: trần alpha", 0.30, 1.00, step=0.05, group="Makeup",
        help="Trần alpha khi slider mascara = 100. Không để 1.0: alpha 1 trên matte nghĩa "
             "là THAY HẲN pixel bằng màu mascara, tức xoá sạch chuyển sáng dọc sợi và biến "
             "hàng mi thành một vệt dán — cùng triết lý `makeup_max` của son.",
        label_en="Mascara: alpha ceiling",
        help_en="Alpha ceiling at mascara slider 100. Not 1.0: alpha 1 on the matte means "
                "REPLACING the pixel with the mascara color outright, wiping the lightness "
                "gradient along each lash and turning the lash line into a decal — same "
                "philosophy as the lipstick `makeup_max`."))
    mascara_thick: float = field(default=0.005, metadata=K(
        "Mascara: bán kính nở dày", 0.0, 0.015, step=0.001, unit="ipd", group="Makeup",
        help="Bán kính nở matte VUÔNG GÓC với sợi — phần 'dày' của mascara (sợi to ra mà "
             "KHÔNG dài ra). 0.005×IPD ra đúng 1 px ở IPD 200 (khổ preview) và 5 px ở IPD "
             "1000 (khổ export) — cùng một độ dày THỊ GIÁC ở mọi độ phân giải, đó là lý do "
             "nó theo IPD chứ không theo px. 0 = chỉ đậm, không dày.",
        label_en="Mascara: thickening radius",
        help_en="Radius of the matte dilation PERPENDICULAR to each lash — the 'volume' "
                "half of mascara (lashes get fatter, never longer). 0.005×IPD is exactly "
                "1 px at IPD 200 (preview size) and 5 px at IPD 1000 (export size) — the "
                "same visual thickness at every resolution, which is why it follows IPD "
                "and not pixels. 0 = darken only, no thickening."))
    mascara_thick_amount: float = field(default=1.0, metadata=K(
        "Mascara: phần dày theo slider", 0.0, 1.0, step=0.05, unit="×", group="Makeup",
        help="Phần độ dày chạy theo slider. 1.0 = kéo slider vừa làm đậm vừa làm dày dần — "
             "đúng thứ tự chuốt mascara thật (lớp đầu bám màu, lớp sau mới lên khối); "
             "0 = slider chỉ làm đậm, không bao giờ dày.",
        label_en="Mascara: slider-driven thickening",
        help_en="How much of the thickening follows the slider. 1.0 = dragging the slider "
                "darkens and gradually thickens — the order real mascara coats in (first "
                "layer deposits color, later layers build volume); 0 = the slider only "
                "darkens, never thickens."))

    # ── Makeup: BA MƯƠI HAI NÚM CÒN TREO NGOÀI TRUNG TÂM CẤU HÌNH (đợt 3) ──────────────
    #
    # Tất cả sống trong `makeup.PENDING_KNOBS` từ trước; `makeup._k()` đọc qua
    # `getattr(t, ...)` nên khai ở đây là nối xong, KHÔNG sửa `makeup.py`.
    #
    # ĐO TRƯỚC KHI NÂNG (demo_train_1/19/33 @1000px, qua `pipeline.apply` thật, mỗi nhóm bật
    # đúng thanh của nó): cả 32 núm đều đổi ảnh — thấp nhất là `makeup_bleed_gamma`
    # (124–279 px, max|Δ| 3.5/255), cao nhất là `makeup_hair_shade_gain` (73.323–144.765 px).
    #
    # BỐN NÚM SÀN/TRẦN cần probe riêng mới thấy sống, và đó là bài học phép đo: `makeup_shade_lo`
    # vặn xuống 0.40 ra ĐÚNG 0 px trên cả ba ảnh — không phải vì núm chết mà vì KHÔNG PIXEL NÀO
    # chạm tới sàn đó. Vặn lên 0.99 (sàn chạm gần hết) mới ra 1.090–2.054 px. Cùng cách với
    # `makeup_hair_shade_lo` và `makeup_hair_shade_hi`.

    # --- son: điều biến theo sáng-tối của chính đôi môi -------------------------------
    makeup_shade_radius: float = field(default=0.050, metadata=K(
        "Son: cỡ mảng bóng được bám theo", 0.010, 0.200, step=0.005, unit="ipd",
        group="Makeup",
        help="Son bám theo khối sáng-tối CỠ NÀY của đôi môi. Phải đủ lớn để vân môi (chi tiết "
             "nhỏ) không lọt vào phép điều biến — điều biến theo vân là màu nhấp nháy theo kết "
             "cấu, nhìn ra ngay. Nới lên 0.150 đổi 1.205–2.752 px, max|Δ| 8.9–11.8/255.",
        label_en="Lips: shading scale the colour follows",
        help_en="Lipstick follows light and shade at THIS scale on the lips. It must be coarse "
                "enough that lip texture (fine detail) stays out of the modulation — modulating "
                "on texture makes the colour flicker with the grain, which reads instantly. "
                "Widening to 0.150 changes 1,205–2,752 px, max|Δ| 8.9–11.8/255."))
    makeup_shade_gain: float = field(default=0.9, metadata=K(
        "Son: mức bám khối sáng-tối", 0.0, 2.0, step=0.05, group="Makeup",
        help="Vùng môi tối hơn nhận màu trầm hơn, vùng bắt sáng nhận màu nhạt hơn — đó là thứ "
             "làm son có KHỐI thay vì là một mảng màu dán. Ở 0.9, chỗ tối hơn 10 đơn vị sáng "
             "nhận màu trầm hơn ~9%. Về 0 là tắt hẳn phần bám khối: son phủ đều tăm tắp, đọc ra "
             "là decal. Đo: về 0 đổi 2.336–4.140 px, max|Δ| 16.7–17.3/255.",
        label_en="Lips: shading-follow strength",
        help_en="Darker parts of the lip take a deeper colour and highlights take a lighter one — "
                "that is what gives lipstick FORM instead of a pasted patch. At 0.9 a spot 10 "
                "brightness units darker takes ~9% deeper colour. At 0 the follow is off "
                "entirely: perfectly flat coverage, reads as a decal. Measured: at 0 it changes "
                "2,336–4,140 px, max|Δ| 16.7–17.3/255."))
    makeup_shade_lo: float = field(default=0.80, metadata=K(
        "Son: sàn của phần bám khối", 0.40, 1.00, step=0.01, unit="×", group="Makeup",
        help="Vùng bắt sáng nhạt nhất trên môi vẫn giữ ít nhất bấy nhiêu phần màu. Nâng sát 1.0 "
             "là bỏ hẳn phần làm nhạt ở chỗ bắt sáng. Đo: 0.80 → 0.40 ra ĐÚNG 0 px trên cả ba "
             "ảnh (không pixel nào chạm tới sàn thấp thế); 0.80 → 0.99 đổi 1.090–2.054 px, "
             "max|Δ| 6.8–11.3/255 — CHỨNG ĐỐI CHIẾU cho thấy núm sống, chỉ là sàn ít khi chạm.",
        label_en="Lips: floor of the shading follow",
        help_en="The brightest highlight on the lip still keeps at least this share of colour. "
                "Push it near 1.0 and the lightening at highlights is gone. Measured: 0.80 → "
                "0.40 changes EXACTLY 0 px on all three images (no pixel reaches a floor that "
                "low); 0.80 → 0.99 changes 1,090–2,054 px, max|Δ| 6.8–11.3/255 — the "
                "counter-evidence that the knob is alive, its floor is just rarely touched."))
    makeup_shade_hi: float = field(default=1.18, metadata=K(
        "Son: trần của phần bám khối", 1.00, 1.60, step=0.01, unit="×", group="Makeup",
        help="Vùng bóng trầm nhất (khe môi) không nhận quá bấy nhiêu phần màu. Không có trần thì "
             "khe môi đổ về ĐEN BỆT. Hạ về 1.02 đổi 851–1.578 px, max|Δ| 15.3–15.9/255.",
        label_en="Lips: ceiling of the shading follow",
        help_en="The deepest shadow (the lip line) takes no more than this share of colour. "
                "Without the ceiling the lip line collapses to FLAT BLACK. Lowering to 1.02 "
                "changes 851–1,578 px, max|Δ| 15.3–15.9/255."))

    makeup_lum_follow: float = field(default=0.5, metadata=K(
        "Son: độ sáng bám theo màu son", 0.0, 1.0, step=0.05, group="Makeup",
        help="Port nhân multiply của GPUPixel (05/09), chỉ ở dải tần thấp. Son trầm làm môi tối "
             "đi đúng như sắc tố hút sáng; son nhạt gần như không đổi độ sáng. 0 = cách pha cũ: "
             "giữ nguyên độ sáng, đỏ gạch ở 100 ra cam san hô (ΔE tới swatch 16–17); 0.5 đưa về "
             "10–12 mà tần cao vẫn giữ 97–100 %. 1.0 là bám hết — tối hơn cả swatch ở môi sáng.",
        label_en="Lips: luminance follows the swatch",
        help_en="Port of GPUPixel's multiply (05/09), low-frequency band only. A deep shade "
                "darkens the lip the way pigment absorbs light; a pale shade barely changes it. "
                "0 = the original blend: luminance untouched, brick red at 100 reads as coral (ΔE to "
                "swatch 16–17); 0.5 brings it to 10–12 while 97–100 % of fine texture survives. "
                "1.0 follows fully — darker than the swatch on bright lips."))
    makeup_gamut_knee: float = field(default=0.85, metadata=K(
        "Son: gối giới hạn gam màu", 0.0, 1.0, step=0.05, group="Makeup",
        help="MK-01/N42 (18/09). Son trầm ở 100 đòi một màu không tồn tại trong sRGB (chroma của "
             "swatch ở L* 41 áp lên khe môi L* 15–35); đường cũ kẹp TỪNG KÊNH nên khe môi nông đi "
             "và sắc trượt về đỏ sơ cấp. Núm này co CHROMA về trong gam mà giữ nguyên L* và sắc độ: "
             "chroma đi nguyên tới (núm × trần gam) rồi nén mềm về trần. 0 = đường cũ từng bit (để "
             "so A/B); 1.0 = giới hạn cứng, vẫn giữ sắc, chỉ đụng pixel đang ngoài/sát biên gam — "
             "son nhạt gần như không đổi pixel nào. Hạ núm là nén SỚM hơn, son trầm nhạt dần: đo "
             "18/09 (demo_train_1, đỏ rượu 100, so với nấc 0.50) Δ đỉnh 12.2/255 ở núm 1.00 · "
             "5.1 ở 0.70 · 1.1 ở 0.45 · 4.3 ở 0.05. Chroma VỐN CÓ của ảnh không bị đụng, vì mỗi "
             "pixel còn một sàn riêng bằng chroma gốc của nó — và chính cái sàn ấy làm núm TIỆM "
             "CẬN dưới ~0.25: hạ tiếp gần như không đổi thêm gì.",
        label_en="Lips: gamut limit knee",
        help_en="MK-01/N42 (18/09). A deep shade at 100 asks for a colour sRGB does not contain "
                "(the swatch's chroma at L* 41 applied to lip creases at L* 15–35); the old path "
                "clipped EACH CHANNEL, which lifts the creases and drags the hue toward primary "
                "red. This knob pulls CHROMA back into gamut while keeping L* and hue: chroma "
                "passes untouched up to (knob × gamut ceiling), then compresses softly toward the "
                "ceiling. 0 = the old path bit for bit (for A/B); 1.0 = hard limit, hue still "
                "kept, touching only pixels outside or next to the gamut boundary — a pale shade "
                "changes almost none. Lowering the knob compresses EARLIER and deep shades read "
                "sheerer: measured 18/09 (demo_train_1, wine red at 100, against the 0.50 notch) "
                "peak Δ 12.2/255 at 1.00 · 5.1 at 0.70 · 1.1 at 0.45 · 4.3 at 0.05. The photo's "
                "OWN chroma is never touched, because every pixel also keeps a floor at its "
                "original chroma — and that floor is why the knob ASYMPTOTES below about 0.25: "
                "lowering it further changes almost nothing."))

    # --- son: kiểu ombre ------------------------------------------------------------
    makeup_ombre_gamma_lo: float = field(default=0.25, metadata=K(
        "Ombre: độ tan ở mức lan tối đa", 0.05, 1.50, step=0.05, group="Makeup",
        help="Khi thanh Spread ở 100 thì màu ombre tan tới đâu. Thấp = gần như phủ kín, chỉ còn "
             "nhạt nhẹ sát viền — ombre lan hết vẫn phải là ombre chứ không thành son phủ đều. "
             "Nâng lên 1.0 đổi 2.084–3.493 px, max|Δ| 2.7–3.4/255.",
        label_en="Ombré: falloff at maximum spread",
        help_en="How far the ombré colour reaches when Spread is at 100. Low = almost full "
                "coverage with only a soft fade at the rim — a fully spread ombré must still be "
                "an ombré, not a flat lip. Raising to 1.0 changes 2,084–3,493 px, max|Δ| "
                "2.7–3.4/255."))
    makeup_ombre_gamma_hi: float = field(default=3.0, metadata=K(
        "Ombre: độ dồn lõi ở mức lan tối thiểu", 1.0, 6.0, step=0.1, group="Makeup",
        help="Khi thanh Spread ở 0 thì màu dồn chặt vào lõi quanh khe miệng tới đâu — đúng dáng "
             "son lòng môi kiểu Hàn. Về 1.0 là ombre gần như biến mất ngay cả ở Spread 0. Đo: "
             "về 1.0 đổi 2.537–4.269 px, max|Δ| 11.8–14.1/255.",
        label_en="Ombré: core concentration at minimum spread",
        help_en="How tightly the colour packs into the core around the lip line when Spread is 0 "
                "— the Korean gradient-lip shape. At 1.0 the ombré all but vanishes even at "
                "Spread 0. Measured: at 1.0 it changes 2,537–4,269 px, max|Δ| 11.8–14.1/255."))
    makeup_ombre_core_w: float = field(default=0.006, metadata=K(
        "Ombre: bề dày lõi khi dựng", 0.001, 0.040, step=0.001, unit="ipd", group="Makeup",
        help="Bề dày nét vẽ lõi ombre lúc dựng trường khoảng cách. Chỉ cần đủ dày để phép đo "
             "khoảng cách có mốc; nó KHÔNG phải bề rộng vệt son và không ảnh hưởng biên son. Nới "
             "lên 0.030 đổi 2.116–3.484 px, max|Δ| 22.4–25.1/255 — nới là lõi đậm nở ra.",
        label_en="Ombré: core stroke width when building",
        help_en="Thickness of the ombré core stroke used to build the distance field. It only "
                "needs to be thick enough to give the distance transform an anchor; it is NOT "
                "the width of the colour band and does not affect the lip edge. Widening to "
                "0.030 changes 2,116–3,484 px, max|Δ| 22.4–25.1/255 — the dark core grows."))

    # --- son: bốn chất son (finish) --------------------------------------------------
    makeup_matte_strength: float = field(default=0.45, metadata=K(
        "Matte: mức dập đốm bóng", 0.0, 1.0, step=0.05, group="Makeup",
        help="Chất Matte hạ bao nhiêu phần đốm bóng vượt trên nền môi, ở thanh 100. Dập hết là "
             "MÔI BỆT NHƯ TƯỢNG — cùng bài học với trần 0.85 của Reduce Shine. Nâng lên 0.90 đổi "
             "1.214–2.026 px, max|Δ| 8.0–10.0/255.",
        label_en="Matte: highlight suppression",
        help_en="How much of the shine above the lip's base level the Matte finish removes at "
                "slider 100. Removing all of it leaves LIPS FLAT AS PLASTER — the same lesson as "
                "Reduce Shine's 0.85 cap. Raising to 0.90 changes 1,214–2,026 px, max|Δ| "
                "8.0–10.0/255."))
    makeup_matte_cap: float = field(default=10.0, metadata=K(
        "Matte: trần phần bóng bị nén", 2.0, 25.0, step=0.5, unit="L*", group="Makeup",
        help="Trần MỀM cho phần độ sáng bị Matte kéo xuống ở mỗi pixel. Một đốm gloss cực gắt "
             "chỉ bị nén tới đây chứ không bị san phẳng về nền — không có trần thì chỗ bóng "
             "nhất thành một CHẤM TỐI, đổi một khuyết điểm sáng lấy một khuyết điểm tối. Hạ về "
             "3.0 đổi 926–1.671 px, max|Δ| 4.8–6.8/255.",
        label_en="Matte: ceiling on the compressed highlight",
        help_en="Soft ceiling on how much brightness Matte pulls down per pixel. A blazing gloss "
                "spot is compressed to here, never flattened to the base — without the ceiling "
                "the shiniest point becomes a DARK DOT, trading a bright flaw for a dark one. "
                "Lowering to 3.0 changes 926–1,671 px, max|Δ| 4.8–6.8/255."))
    makeup_matte_pct: float = field(default=55.0, metadata=K(
        "Matte: phân vị 'mức nền môi'", 20.0, 80.0, step=1.0, unit="%", group="Makeup",
        help="Mức sáng nào được coi là 'nền của đôi môi này'. Chỉ phần vượt LÊN TRÊN mức đó mới "
             "là đốm bóng để Matte nén. Hạ là coi nhiều phần môi hơn là 'đang bóng' và Matte ăn "
             "sâu hơn. Hạ về 25 đổi 1.885–3.149 px, max|Δ| 5.1–6.2/255.",
        label_en="Matte: 'lip base level' percentile",
        help_en="Which brightness counts as 'this lip's base'. Only what rises ABOVE it is the "
                "shine Matte compresses. Lower means more of the lip is treated as shine and "
                "Matte bites deeper. Dropping to 25 changes 1,885–3,149 px, max|Δ| 5.1–6.2/255."))
    makeup_velvet_scale: float = field(default=0.5, metadata=K(
        "Velvet: phần Matte được dùng", 0.0, 1.0, step=0.05, unit="×", group="Makeup",
        help="Velvet chính là Matte nhân hệ số này — nửa đường giữa Tint và Matte. Về 1.0 là "
             "Velvet trùng Matte về độ dập bóng (chỉ còn khác ở phần ghìm bão hoà), về 0 là "
             "Velvet không dập bóng nữa. Nâng lên 1.0 đổi 1.079–1.861 px, max|Δ| 4.0–5.0/255.",
        label_en="Velvet: share of Matte applied",
        help_en="Velvet IS Matte times this factor — halfway between Tint and Matte. At 1.0 "
                "Velvet matches Matte's shine suppression (only the saturation damping still "
                "differs); at 0 Velvet stops suppressing shine. Raising to 1.0 changes "
                "1,079–1,861 px, max|Δ| 4.0–5.0/255."))
    makeup_velvet_sat: float = field(default=0.88, metadata=K(
        "Velvet: mức ghìm rực rỡ", 0.50, 1.00, step=0.01, unit="×", group="Makeup",
        help="Velvet ghìm độ rực của màu đích còn bấy nhiêu — 'bão hoà trầm' của nhung: màu CHÌM "
             "XUỐNG thay vì rực lên. Về 1.0 là bỏ hẳn nét nhung, chỉ còn Matte nhẹ. Hạ về 0.60 "
             "đổi 2.875–4.723 px, max|Δ| 18.7–22.0/255.",
        label_en="Velvet: saturation damping",
        help_en="Velvet holds the target colour's vividness down to this share — velvet's "
                "'muted' saturation: the colour SINKS rather than glows. At 1.0 the velvet "
                "character is gone and only a light Matte remains. Lowering to 0.60 changes "
                "2,875–4,723 px, max|Δ| 18.7–22.0/255."))
    makeup_gloss_gain: float = field(default=7.0, metadata=K(
        "Gloss: mức bóng tối đa", 0.0, 20.0, step=0.5, unit="L*", group="Makeup",
        help="Đốm bóng của chất Gloss được nâng sáng tối đa bấy nhiêu, khi Gloss = 100 và thanh "
             "son = 100. Cùng cỡ với biên độ Radiance của da; vượt xa hơn là ĐỐM BÓNG NHỰA. Hạ "
             "về 2.0 đổi 1.100–1.944 px, max|Δ| 12.1/255.",
        label_en="Gloss: maximum shine lift",
        help_en="How far Gloss lifts its highlight at Gloss = 100 and lip slider = 100. The same "
                "order as the skin Radiance amplitude; far beyond it and you get a PLASTIC "
                "shine spot. Lowering to 2.0 changes 1,100–1,944 px, max|Δ| 12.1/255."))
    makeup_gloss_span: float = field(default=12.0, metadata=K(
        "Gloss: bề rộng dải bóng", 2.0, 30.0, step=0.5, unit="L*", group="Makeup",
        help="Đốm bóng mọc lên từ dải sáng nào PHÍA TRÊN mức nền môi. Rộng thì bóng tràn xuống "
             "cả vùng trung gian; hẹp thì bóng chỉ bám đúng đỉnh sáng. Điểm mấu chốt: đốm bóng "
             "mọc từ chính chỗ ĐANG bắt sáng, không phải vẽ một đốm giả ở chỗ tối. Hạ về 4.0 đổi "
             "1.009–1.499 px, max|Δ| 12.8–13.0/255.",
        label_en="Gloss: width of the shine band",
        help_en="Which brightness band ABOVE the lip base the shine grows out of. Wide and the "
                "gloss spills into the midtones; narrow and it clings to the very peaks. The "
                "point: the shine grows from where light ALREADY falls, it is never a fake "
                "specular painted into shadow. Lowering to 4.0 changes 1,009–1,499 px, max|Δ| "
                "12.8–13.0/255."))

    # --- son: hình dạng vùng ăn màu --------------------------------------------------
    makeup_bleed_gamma: float = field(default=1.8, metadata=K(
        "Son: dáng tắt của đuôi lem", 0.5, 5.0, step=0.1, group="Makeup",
        help="Đuôi son lan ra ngoài mép TẮT theo dáng nào. Trên 1.0 thì đuôi tắt HẲN ở đầu mút, "
             "không để lại một đường cắt mờ ở đúng bán kính lem; càng lớn thì màu càng dồn sát "
             "mép môi. 1.8 dốc gần thẳng ở gốc (nối mượt với phần lõi) mà vẫn tắt êm ở ngọn. "
             "Nâng lên 8.0 đổi 124–279 px, max|Δ| 3.5–3.6/255 — núm nhẹ tay nhất trong nhóm.",
        label_en="Lips: shape of the bleed falloff",
        help_en="How the colour tail past the lip edge DIES OUT. Above 1.0 the tail truly reaches "
                "zero, leaving no faint cut line at the bleed radius; higher pulls the colour "
                "tighter to the lip edge. 1.8 is near-linear at the root (joining smoothly onto "
                "the core) while still fading softly at the tip. Raising to 8.0 changes 124–279 "
                "px, max|Δ| 3.5–3.6/255 — the gentlest knob in this group."))
    makeup_hole_grow: float = field(default=0.010, metadata=K(
        "Son: khe an toàn quanh mép trong", 0.0, 0.050, step=0.001, unit="ipd",
        group="Makeup",
        help="Chừa một khe quanh mép TRONG của miệng trước khi tô, vì mốc landmark hay trượt nhẹ "
             "khi cười. Nới lên 0.040 đổi 933–4.189 px, max|Δ| 29.2–31.8/255 — nới quá thì lòng "
             "môi bị chừa trắng thành một vệt không ăn son.",
        label_en="Lips: safety gap at the inner mouth line",
        help_en="Leaves a gap around the INNER mouth line before painting, because the landmarks "
                "drift slightly in a wide smile. Widening to 0.040 changes 933–4,189 px, max|Δ| "
                "29.2–31.8/255 — too wide and the inner lip is left bare as an unpainted band."))

    # --- kính áp tròng ---------------------------------------------------------------
    makeup_lens_feather: float = field(default=0.006, metadata=K(
        "Lens: độ mềm biên mống mắt", 0.001, 0.030, step=0.001, unit="ipd", group="Makeup",
        help="Nhỏ hơn hẳn độ mềm biên môi (0.012) VÌ MỘT LÝ DO HÌNH HỌC: mống mắt chỉ rộng ~0.24 "
             "IPD, nên cùng một bề mềm đặt lên một đĩa nhỏ bằng một phần tư sẽ ăn hết vào GIỮA "
             "mống, làm nhạt màu đúng ở chỗ đáng đậm nhất. Nới lên 0.030 đổi 334–355 px, "
             "max|Δ| 22.8–24.3/255.",
        label_en="Lens: iris edge softness",
        help_en="Much smaller than the lip feather (0.012) FOR A GEOMETRIC REASON: the iris is "
                "only ~0.24 IPD wide, so the same softness on a disc a quarter the size eats "
                "into the MIDDLE of the iris, washing out the colour exactly where it should be "
                "strongest. Widening to 0.030 changes 334–355 px, max|Δ| 22.8–24.3/255."))
    makeup_lens_dark: float = field(default=22.0, metadata=K(
        "Lens: ngưỡng coi là đồng tử", 5.0, 50.0, step=1.0, unit="L*", group="Makeup",
        help="Tối hơn mức này thì coi là ĐỒNG TỬ hoặc bóng mi và KHÔNG nhuộm. Không phải khẩu "
             "vị: đồng tử gần như đen nên sắc của nó chỉ là nhiễu, đổi màu ở đó cho ra một CON "
             "NGƯƠI CÓ MÀU — thứ mắt người đọc ra là giả ngay lập tức. Nâng lên 45 đổi 443–568 "
             "px, max|Δ| 41.6–44.4/255.",
        label_en="Lens: pupil threshold",
        help_en="Darker than this counts as PUPIL or lash shadow and is never tinted. Not a "
                "matter of taste: the pupil is nearly black so its chroma is pure noise, and "
                "shifting colour there produces a COLOURED PUPIL — something the eye reads as "
                "fake instantly. Raising to 45 changes 443–568 px, max|Δ| 41.6–44.4/255."))
    makeup_lens_dark_span: float = field(default=10.0, metadata=K(
        "Lens: bề rộng chuyển từ đồng tử ra", 1.0, 30.0, step=0.5, unit="L*", group="Makeup",
        help="Dải chuyển mềm phía trên ngưỡng đồng tử. Có dải mới nối mượt từ đồng tử ra vân "
             "mống; cắt ngang là hiện MỘT VÒNG TRÒN SẮC quanh con ngươi. Nâng lên 30 đổi 417–544 "
             "px, max|Δ| 26.3–29.1/255.",
        label_en="Lens: transition width out of the pupil",
        help_en="Soft ramp above the pupil threshold. With it the tint blends smoothly from pupil "
                "into iris fibre; without it A HARD RING appears around the pupil. Raising to 30 "
                "changes 417–544 px, max|Δ| 26.3–29.1/255."))
    makeup_lens_bright: float = field(default=78.0, metadata=K(
        "Lens: ngưỡng coi là đốm bắt sáng", 50.0, 100.0, step=1.0, unit="L*", group="Makeup",
        help="Sáng hơn mức này thì coi là ĐỐM BẮT SÁNG (catchlight) và KHÔNG nhuộm. Giữ nguyên "
             "độ sáng không cứu được nó: một đốm trắng bị dịch sắc sẽ thành ĐỐM CÓ MÀU, mà "
             "catchlight là chi tiết người xem nhìn đầu tiên trong con mắt. Hạ về 55 đổi 89–107 "
             "px, max|Δ| 44.1–51.2/255 — ít pixel nhưng lệch rất mạnh, đúng bản chất một đốm nhỏ.",
        label_en="Lens: catchlight threshold",
        help_en="Brighter than this counts as a CATCHLIGHT and is never tinted. Preserving "
                "lightness does not save it: a white speck shifted in hue becomes a COLOURED "
                "speck, and the catchlight is the first detail anyone looks at in an eye. "
                "Lowering to 55 changes 89–107 px, max|Δ| 44.1–51.2/255 — few pixels, huge "
                "deviation, exactly what a small bright speck looks like."))
    makeup_lens_bright_span: float = field(default=12.0, metadata=K(
        "Lens: bề rộng chuyển vào đốm sáng", 1.0, 30.0, step=0.5, unit="L*", group="Makeup",
        help="Dải chuyển mềm phía dưới ngưỡng đốm bắt sáng — cùng vai trò với dải chuyển của "
             "đồng tử, ở đầu sáng. Nâng lên 30 đổi 48–73 px, max|Δ| 21.7–30.8/255.",
        label_en="Lens: transition width into the catchlight",
        help_en="Soft ramp below the catchlight threshold — the same role as the pupil ramp, at "
                "the bright end. Raising to 30 changes 48–73 px, max|Δ| 21.7–30.8/255."))
    makeup_lens_limbal_w: float = field(default=0.16, metadata=K(
        "Lens: bề dày vành limbal", 0.02, 0.50, step=0.01, unit="×r", group="Makeup",
        help="Tính theo BÁN KÍNH mống mắt nên tự bất biến theo độ phân giải và theo cỡ mắt. 0.16 "
             "là dải ngoài cùng của mống — đúng chỗ vành limbal thật nằm. Nới lên 0.40 đổi "
             "229–287 px, max|Δ| 5.5–5.8/255; nới quá là vành ăn vào giữa mống, không còn ra "
             "vành nữa.",
        label_en="Lens: limbal ring thickness",
        help_en="Measured in IRIS RADII, so it is automatically invariant to resolution and eye "
                "size. 0.16 is the outermost band of the iris — where the real limbal ring sits. "
                "Widening to 0.40 changes 229–287 px, max|Δ| 5.5–5.8/255; too wide and the ring "
                "creeps into the middle of the iris and stops reading as a ring."))
    makeup_lens_limbal_gain: float = field(default=9.0, metadata=K(
        "Lens: độ đậm tối đa của vành limbal", 0.0, 25.0, step=0.5, unit="L*", group="Makeup",
        help="Mép ngoài mống mắt bị làm tối tối đa bấy nhiêu khi thanh Limbal ở 100. Quá mức này "
             "là MỘT VÒNG KẺ ĐEN quanh mống — kiểu lens fantasy, không phải lens tự nhiên. Nâng "
             "lên 20 đổi 135–152 px, max|Δ| 10.6–10.7/255.",
        label_en="Lens: maximum limbal ring darkness",
        help_en="How far the outer iris edge is darkened at Limbal = 100. Past this it becomes A "
                "BLACK OUTLINE around the iris — fantasy lenses, not natural ones. Raising to 20 "
                "changes 135–152 px, max|Δ| 10.6–10.7/255."))

    # --- khử vân/vảy môi (thanh nằm ở tab Retouch) ------------------------------------
    makeup_flake_scale: float = field(default=0.014, metadata=K(
        "Vảy môi: bề rộng lớn nhất của một vảy", 0.004, 0.040, step=0.001, unit="ipd",
        group="Makeup",
        help="Chỉ thứ HẸP HƠN mức này bị coi là vảy khô, nên đốm bóng (rộng gấp nhiều lần) và "
             "khối sáng-tối của môi đứng ngoài. Đo trên bộ demo: vảy khô nằm trong 0.006–0.018 "
             "IPD. Nới lên 0.040 đổi 1.360–3.183 px, max|Δ| 12.6–20.3/255 — nới là bắt đầu cạo "
             "cả khối môi thật.",
        label_en="Lip flakes: largest flake width",
        help_en="Only structures NARROWER than this count as dry flakes, which keeps gloss spots "
                "(many times wider) and the lip's own light-and-shade out of it. Measured on the "
                "demo set: dry flakes fall in 0.006–0.018 IPD. Widening to 0.040 changes "
                "1,360–3,183 px, max|Δ| 12.6–20.3/255 — wide enough to start shaving the lip's "
                "real form."))
    makeup_flake_cap: float = field(default=9.0, metadata=K(
        "Vảy môi: trần hạ sáng mỗi pixel", 2.0, 20.0, step=0.5, unit="L*", group="Makeup",
        help="Trần MỀM của phần độ sáng bị hạ ở mỗi pixel. Không có trần thì một vảy cháy sáng "
             "bị kéo xuống cả chục bậc và để lại MỘT CHẤM TỐI — đổi một khuyết điểm sáng lấy một "
             "khuyết điểm tối. Hạ về 2.0 đổi 557–1.300 px, max|Δ| 12.3–16.1/255.",
        label_en="Lip flakes: per-pixel darkening ceiling",
        help_en="Soft ceiling on the brightness pulled off each pixel. Without it a blown-out "
                "flake is dragged down a dozen steps and leaves A DARK DOT — trading a bright "
                "flaw for a dark one. Lowering to 2.0 changes 557–1,300 px, max|Δ| 12.3–16.1/255."))
    makeup_flake_crack: float = field(default=0.45, metadata=K(
        "Vảy môi: phần rãnh tối được nâng", 0.0, 1.0, step=0.05, unit="×", group="Makeup",
        help="Rãnh TỐI được nâng lên bấy nhiêu, so với vảy SÁNG được hạ xuống trọn vẹn. Nhỏ hơn "
             "1 có chủ ý: rãnh môi là VÂN MÔI THẬT — xoá hết là đôi môi nhựa. Vảy khô mới là "
             "khuyết điểm nên nó chịu trọn hệ số 1. Về 0 (không đụng rãnh) đổi 569–1.190 px, "
             "max|Δ| 6.5–7.9/255.",
        label_en="Lip flakes: share of dark creases lifted",
        help_en="How much the DARK creases are lifted, relative to bright flakes being fully "
                "removed. Deliberately below 1: lip creases are REAL LIP TEXTURE — erase them "
                "and you get plastic lips. Dry flakes are the actual defect, so they take the "
                "full factor of 1. Setting it to 0 (creases untouched) changes 569–1,190 px, "
                "max|Δ| 6.5–7.9/255."))
    makeup_flake_max: float = field(default=0.85, metadata=K(
        "Vảy môi: trần cường độ", 0.0, 1.0, step=0.05, unit="×", group="Makeup",
        help="Thanh ở 100 chỉ hạ bấy nhiêu phần biên độ vảy ĐO ĐƯỢC. Cùng lệ với trần 0.85 của "
             "Reduce Shine: chừa lại một phần là điều kiện để da (và môi) còn ra chất da. Hạ về "
             "0.30 đổi 1.016–2.018 px, max|Δ| 11.1–13.5/255.",
        label_en="Lip flakes: strength ceiling",
        help_en="At slider 100 only this share of the MEASURED flake amplitude is removed. Same "
                "rule as Reduce Shine's 0.85 cap: leaving some behind is the condition for skin "
                "(and lips) to still read as skin. Lowering to 0.30 changes 1,016–2,018 px, "
                "max|Δ| 11.1–13.5/255."))

    # --- nhuộm tóc -------------------------------------------------------------------
    makeup_hair_floor: float = field(default=0.030, metadata=K(
        "Nhuộm tóc: sàn cắt của mask tóc", 0.0, 0.150, step=0.005, unit="α", group="Makeup",
        help="Bộ phân vùng trả một NỀN MỜ ~0.017 trên KHẮP khung (đo 01/08 trên 8 ảnh: trung "
             "bình 0.0166, lớn nhất 0.0200 ở chỗ cách người ≥0.15 IPD). Không trừ nền đó đi thì "
             "nhuộm mạnh sẽ ÁM MÀU CẢ TẤM PHÔNG. 0.030 cho lề gần gấp đôi ca xấu nhất mà sợi tóc "
             "thật (alpha 0.2–1.0) gần như không suy suyển. Nâng lên 0.20 đổi 12.679–19.027 px — "
             "nâng quá là mất luôn những sợi mảnh ở rìa mái.",
        label_en="Hair dye: hair-mask cutoff floor",
        help_en="The segmenter returns a FAINT FLOOR of ~0.017 across the WHOLE frame (measured "
                "01/08 on 8 images: mean 0.0166, worst 0.0200 at ≥0.15 IPD from the person). "
                "Without subtracting it, strong dye TINTS THE ENTIRE BACKDROP. 0.030 gives "
                "nearly double the margin of the worst case while real strands (alpha 0.2–1.0) "
                "barely move. Raising to 0.20 changes 12,679–19,027 px — too high and the fine "
                "strands at the hair's edge are lost."))
    makeup_hair_feather: float = field(default=0.008, metadata=K(
        "Nhuộm tóc: độ mềm biên mask", 0.001, 0.040, step=0.001, unit="ipd", group="Makeup",
        help="Bề mềm thêm cho biên mask tóc. Nhỏ, vì bước bám cạnh đã kéo biên về đúng sợi thật "
             "(đo 01/08: mức bám cạnh 0.556–0.703 lên 0.791–0.971) — feather rộng ở đây là PHÁ "
             "LẠI chính công đó. Nới lên 0.040 đổi 12.474–20.347 px, max|Δ| 8.2–9.9/255.",
        label_en="Hair dye: mask edge softness",
        help_en="Extra feather on the hair-mask edge. Small, because the edge-aware pass already "
                "snapped the boundary onto real strands (measured 01/08: edge adherence 0.556–"
                "0.703 up to 0.791–0.971) — a wide feather here UNDOES that work. Widening to "
                "0.040 changes 12,474–20,347 px, max|Δ| 8.2–9.9/255."))
    makeup_hair_shade_gain: float = field(default=0.55, metadata=K(
        "Nhuộm tóc: mức bám khối sáng-tối", 0.0, 1.50, step=0.05, group="Makeup",
        help="Thấp hơn hẳn của môi (0.90) vì dải sáng-tối của MÁI TÓC rộng gấp nhiều lần dải của "
             "ĐÔI MÔI: cùng một hệ số ở đây sẽ đẩy vùng bóng tóc vượt trần và vùng bắt sáng về "
             "gần xám. Về 0 là thuốc nhuộm phủ đều tăm tắp, mái tóc thành một mảng màu dán — đổi "
             "73.323–144.765 px, max|Δ| 7.9–8.4/255, núm mạnh tay nhất trong cả nhóm Makeup.",
        label_en="Hair dye: shading-follow strength",
        help_en="Much lower than the lips' 0.90 because a HEAD OF HAIR spans a far wider "
                "light-to-dark range than a pair of LIPS: the same factor here would push shadowed "
                "hair past the ceiling and blown highlights toward grey. At 0 the dye covers "
                "perfectly flat and the hair becomes a pasted colour patch — changing "
                "73,323–144,765 px, max|Δ| 7.9–8.4/255, the strongest knob in the whole Makeup "
                "group."))
    makeup_hair_shade_lo: float = field(default=0.70, metadata=K(
        "Nhuộm tóc: sàn của phần bám khối", 0.30, 1.00, step=0.01, unit="×", group="Makeup",
        help="Sợi bắt sáng nhất vẫn giữ ít nhất bấy nhiêu phần màu nhuộm. Đo: hạ xuống 0.30 chỉ "
             "đổi 6 px (sàn thấp thế gần như không ai chạm); nâng lên 0.99 — tức bỏ hẳn phần làm "
             "nhạt ở chỗ bắt sáng — đổi 40.682–73.886 px, max|Δ| 7.6–8.2/255. ĐÂY LÀ CHỨNG ĐỐI "
             "CHIẾU: núm sống, chỉ là sàn hiếm khi chạm tới.",
        label_en="Hair dye: floor of the shading follow",
        help_en="The brightest strands still keep at least this share of dye. Measured: lowering "
                "to 0.30 changes only 6 px (almost nothing reaches a floor that low); raising to "
                "0.99 — removing the lightening at highlights entirely — changes 40,682–73,886 "
                "px, max|Δ| 7.6–8.2/255. THAT IS THE COUNTER-EVIDENCE: the knob is alive, its "
                "floor is simply rarely reached."))
    makeup_hair_shade_hi: float = field(default=1.25, metadata=K(
        "Nhuộm tóc: trần của phần bám khối", 1.00, 1.80, step=0.01, unit="×", group="Makeup",
        help="Vùng tóc trầm nhất nhận đậm hơn tối đa bấy nhiêu. Hạ về 1.0 — tức bỏ hẳn phần làm "
             "đậm ở vùng bóng — đổi 12.683–59.757 px, max|Δ| 1.1–1.9/255 (nhiều pixel, lệch nhẹ: "
             "đúng dáng của một phép điều biến trải rộng).",
        label_en="Hair dye: ceiling of the shading follow",
        help_en="How much deeper the darkest hair may take the dye. Lowering to 1.0 — removing "
                "the deepening in shadow entirely — changes 12,683–59,757 px, max|Δ| 1.1–1.9/255 "
                "(many pixels, small deviation: the signature of a broadly spread modulation)."))

    # ══ ĐỢT 4 (02/08) · BỐN NHÓM CÒN THIẾU: MÁ · MẮT · MÀY · KHỐI ═════════════════════
    # Bốn nhóm này có params từ 31/07 và có UI từ 10:52 cùng ngày, mà engine KHÔNG VẼ GÌ.
    # 17 núm dưới đây là toàn bộ phần "engine" của chúng — người dùng chỉ có biên độ + màu.
    #
    # MỌI SỐ MẶC ĐỊNH ĐO TRÊN demo_train_1 / _19 / _33 @900px, bảng đầy đủ trong báo cáo
    # đợt 4. Đơn vị chiều dài LUÔN là IPD, không bao giờ là pixel — đó là điều kiện để
    # preview 900px và bản xuất 44MP ra cùng một khuôn mặt.

    # ── Má hồng ────────────────────────────────────────────────────────────────────────
    makeup_blush_max: float = field(default=0.42, metadata=K(
        "Má hồng: trần cường độ", 0.10, 1.00, step=0.02, group="Makeup",
        help="Alpha hiệu dụng của phép NHÂN khi thanh má = 100. Cùng vai trò `makeup_max` của "
             "son, tách riêng vì phấn má phủ một mảng RỘNG gấp nhiều lần đôi môi nên cùng một "
             "alpha cho ra ấn tượng đậm hơn hẳn. 0.42 là mức 'ửng hồng thấy rõ mà vẫn là da'; "
             "trên 0.7 thì hai gò má đọc ra là hai mảng phấn.",
        label_en="Blush: intensity ceiling",
        help_en="Effective alpha of the multiply at blush slider 100. Same role as the lipstick "
                "`makeup_max`, kept separate because blush covers a far LARGER area, so the same "
                "alpha reads much heavier. 0.42 is a clear flush that still reads as skin; past "
                "0.7 the cheeks read as two patches of powder."))
    makeup_blush_keep_l: float = field(default=0.55, metadata=K(
        "Má hồng: bù lại độ sáng đã mất", 0.0, 1.0, step=0.05, group="Makeup",
        help="Phép nhân luôn làm TRẦM (mọi kênh của màu đều ≤ 1). 0 = giữ nguyên độ trầm đó — "
             "đúng phấn bột dày; 1 = bù lại hết, chỉ còn thuần đổi sắc. 0.55 giữ một chút trầm "
             "cho gò má có khối mà không làm nửa mặt tối đi. Đẩy lên 1.0 là hệ số nhân của kênh "
             "đỏ vượt 1 và vùng bắt sáng trên gò má có thể cháy.",
        label_en="Blush: restore the luminance it eats",
        help_en="A multiply always DARKENS (every channel of the colour is at most 1). 0 keeps "
                "that darkening — true for a thick powder; 1 restores it fully, leaving a pure "
                "hue shift. 0.55 keeps a little depth in the cheekbone without dimming half the "
                "face. Pushed to 1.0 the red channel's gain passes 1 and cheek highlights can "
                "clip."))
    makeup_blush_rise: float = field(default=0.30, metadata=K(
        "Má hồng: nâng lên phía gò má", 0.0, 0.80, step=0.05, group="Makeup",
        help="Vùng má giải phẫu chạy từ bờ mi dưới xuống tận mép môi trên; phấn má thật nằm ở "
             "NỬA TRÊN của nó, trên đỉnh gò má. Núm này nâng lõi phấn lên bấy nhiêu lần nửa "
             "chiều cao vùng má. 0 = phủ đều cả má (đánh thấp kiểu retro), 0.8 = sát bờ mi dưới.",
        label_en="Blush: lift toward the cheekbone",
        help_en="The anatomical cheek region runs from the lower lash line down to the top lip; "
                "real blush sits in its UPPER half, over the cheekbone. This lifts the blush core "
                "by that fraction of the cheek's half-height. 0 covers the whole cheek (a low, "
                "retro placement), 0.8 sits right under the lower lid."))
    makeup_blush_spread: float = field(default=0.80, metadata=K(
        "Má hồng: độ loang của lõi phấn", 0.30, 2.00, step=0.05, group="Makeup",
        help="Bề rộng cửa sổ dọc quanh lõi, tính theo nửa chiều cao vùng má. Nhỏ là một dải "
             "phấn hẹp bám đúng gò má; lớn là loang gần hết má và núm `rise` mất tác dụng. "
             "Cửa sổ là Gauss nên không có mép nào để mắt bám vào ở bất kỳ giá trị nào.",
        label_en="Blush: how far the core spreads",
        help_en="Width of the vertical window around the core, in units of the cheek's "
                "half-height. Small gives a narrow sweep hugging the cheekbone; large spreads "
                "over most of the cheek and makes `rise` moot. The window is Gaussian, so no "
                "value produces an edge for the eye to catch."))
    makeup_blush_spread_u: float = field(default=0.70, metadata=K(
        "Má hồng: độ loang ngang của lõi phấn", 0.30, 2.00, step=0.05, group="Makeup",
        help="Port đốm phấn bầu dục của GPUPixel (05/09): thêm cửa sổ Gauss NGANG quanh tâm má, "
             "tính theo nửa bề rộng vùng má, để phấn tan về mọi phía thay vì chạy tới cánh mũi "
             "và dừng ở mép vùng. 0.70: phủ 94–96 % vùng má, độ dốc mép giảm 0.89–1.28 → "
             "0.55–1.15. Nhỏ là một đốm tròn trên táo má; 2.0 gần như là bản 02/08.",
        label_en="Blush: horizontal spread of the core",
        help_en="Port of GPUPixel's oval blush patch (05/09): a HORIZONTAL Gaussian window "
                "around the cheek centre, in units of the cheek's half-width, so the powder fades "
                "in every direction instead of running to the nostril and stopping at the region "
                "edge. 0.70 covers 94–96 % of the cheek and lowers edge steepness 0.89–1.28 → "
                "0.55–1.15. Small is a round dot on the apple; 2.0 is nearly the 02/08 build."))

    # ── Phấn mắt ───────────────────────────────────────────────────────────────────────
    makeup_lid_max: float = field(default=0.45, metadata=K(
        "Phấn mắt: trần cường độ", 0.10, 1.00, step=0.02, group="Makeup",
        help="Alpha hiệu dụng của phép NHÂN khi thanh phấn mắt = 100. Cao hơn má vì dải mí hẹp "
             "và người ta chấp nhận phấn mắt đậm hơn phấn má; 1.0 là nhân thẳng màu vào da, tức "
             "một màu phẳng đè lên nếp mí.",
        label_en="Eyeshadow: intensity ceiling",
        help_en="Effective alpha of the multiply at eyeshadow slider 100. Higher than blush "
                "because the lid band is narrow and eyeshadow is expected to be stronger than "
                "blush; 1.0 multiplies the colour in raw, i.e. a flat wash over the lid crease."))
    makeup_lid_reach: float = field(default=0.22, metadata=K(
        "Phấn mắt: bề cao dải mí", 0.05, 0.45, step=0.01, unit="ipd", group="Makeup",
        help="Dải phấn cao bấy nhiêu tính từ bờ mi trên đi LÊN. Đây là mong muốn, không phải "
             "kết quả: trần thật là mép dưới chân mày của chính khuôn mặt đó, và khe mí→mày đo "
             "được chỉ 0.072–0.147 IPD trên ba ảnh mẫu — nên ở mặc định gần như luôn là chân mày "
             "quyết định, đúng như đánh phấn thật (tán hết bầu mắt rồi dừng dưới mày).",
        label_en="Eyeshadow: lid band height",
        help_en="How far the band reaches UP from the upper lash line. This is a wish, not a "
                "result: the real ceiling is that face's own lower brow edge, and the measured "
                "lid-to-brow gap is only 0.072–0.147 IPD across three reference photos — so at "
                "the default the brow almost always decides, exactly like real application "
                "(blend the whole lid, stop under the brow)."))
    makeup_lid_wing: float = field(default=0.55, metadata=K(
        "Phấn mắt: vuốt dày ở đuôi mắt", 0.0, 1.50, step=0.05, group="Makeup",
        help="Dải dày thêm bấy nhiêu lần ở KHOÉ NGOÀI so với khoé trong. 0 = dải đều tăm tắp — "
             "đúng hình một cái băng dán, vì mắt thật không bao giờ được đánh đều. Cao là look "
             "'mắt mèo' kéo dài đuôi.",
        label_en="Eyeshadow: outer-corner taper",
        help_en="How much thicker the band is at the OUTER corner than the inner. 0 gives a "
                "perfectly even band — the shape of a sticking plaster, because no real eye is "
                "shaded evenly. High gives the elongated cat-eye look."))
    makeup_lid_feather: float = field(default=0.030, metadata=K(
        "Phấn mắt: độ mềm biên dải", 0.004, 0.080, step=0.002, unit="ipd", group="Makeup",
        help="Phấn mắt phải TAN, không được có viền. Rộng hơn son (0.012 IPD) gấp hơn hai lần vì "
             "son có một đường viền giải phẫu thật để bám còn phấn thì không. Hai cửa cấm (lòng "
             "trắng mắt, chân mày) nhân vào SAU bước này nên nới núm KHÔNG bao giờ làm phấn rơi "
             "vào mắt hay leo lên mày.",
        label_en="Eyeshadow: band edge softness",
        help_en="Eyeshadow must FADE, never show a rim. More than twice the lipstick value "
                "(0.012 IPD) because lipstick has a real anatomical edge to hug and powder does "
                "not. The two hard exclusions (eye white, brow) are multiplied in AFTER this "
                "step, so widening the knob can never drop powder into the eye or onto the "
                "brow."))

    # ── Chân mày ───────────────────────────────────────────────────────────────────────
    makeup_brow_feather: float = field(default=0.020, metadata=K(
        "Mày: độ mềm biên mask", 0.006, 0.060, step=0.002, unit="ipd", group="Makeup",
        help="Biên mask mày tan ra ngoài bấy nhiêu IPD, sau khi lõi đã được nở nhẹ (nở trước, "
             "mềm sau — cùng phép chống bậc thang của dải mí). Rộng hơn feather chung 0.012 "
             "của đa giác landmark vì chân mày không có đường viền giải phẫu sắc nào để bám: "
             "sợi thưa dần ra da, biên mask phải thưa theo. Hẹp quá thì nhuộm đậm lộ ĐƯỜNG CẮT "
             "quanh hàng mày; rộng quá thì màu lem lên trán và mí trên.",
        label_en="Brows: mask edge softness",
        help_en="How far (in IPD) the brow mask fades outward, after the core is slightly "
                "grown (grow first, soften second — the same anti-staircase trick as the "
                "eyeshadow band). Wider than the generic 0.012 landmark feather because a brow "
                "has no sharp anatomical outline to hug: strands thin out into skin, so the "
                "mask edge must thin with them. Too narrow and heavy tinting shows a CUT LINE "
                "around the brow; too wide and colour bleeds onto the forehead and upper lid."))
    makeup_brow_dark: float = field(default=16.0, metadata=K(
        "Mày: mức hạ sáng tối đa của sợi", 2.0, 40.0, step=1.0, unit="L*", group="Makeup",
        help="Sợi mày TỐI NHẤT bị hạ nhiều nhất bấy nhiêu L* khi thanh = 100. Chỉ SỢI bị hạ, da "
             "giữa sợi gần như đứng yên — đó là lý do mày đậm lên mà vẫn ra sợi. Đẩy quá cao thì "
             "sợi đổ về đen bệt và cả hàng mày thành một vệt.",
        label_en="Brows: maximum strand darkening",
        help_en="The DARKEST brow strands drop by at most this many L* at slider 100. Only "
                "STRANDS drop; the skin between them barely moves — that is why the brow gets "
                "denser while still reading as hair. Pushed too high the strands collapse to flat "
                "black and the whole brow becomes one smear."))
    makeup_brow_span: float = field(default=18.0, metadata=K(
        "Mày: dải L* phân biệt sợi với da", 5.0, 40.0, step=1.0, unit="L*", group="Makeup",
        help="Pixel tối hơn mốc da-giữa-sợi bấy nhiêu L* thì được coi là SỢI hoàn toàn. Hẹp là "
             "chỉ đúng lõi sợi ăn màu (mày thưa nhìn còn thưa hơn); rộng là cả bóng nhạt quanh "
             "sợi cũng ăn, mày dày lên nhưng dễ nhoè thành mảng.",
        label_en="Brows: L* span separating hair from skin",
        help_en="A pixel this many L* below the between-strand skin level counts as fully HAIR. "
                "Narrow means only strand cores take colour (sparse brows look sparser); wide "
                "means the soft shadow around each strand takes it too — denser brows, but they "
                "blur toward a patch."))
    makeup_brow_gamma_hi: float = field(default=1.70, metadata=K(
        "Mày: chọn lọc ở mức kéo NHẸ", 1.00, 3.50, step=0.05, group="Makeup",
        help="Số mũ của trọng số theo độ tối khi thanh mày còn thấp. Cao = CHỈ những sợi đậm "
             "nhất ăn màu, đúng động tác dặm nhẹ bằng chì. Về 1.0 là ngay ở mức 20 da giữa sợi "
             "đã bắt đầu ăn màu và mày mất dáng sợi ngay từ nấc đầu tiên.",
        label_en="Brows: selectivity at LIGHT settings",
        help_en="Exponent of the darkness weighting when the brow slider is low. High means ONLY "
                "the deepest strands take colour — the motion of lightly touching up with a "
                "pencil. At 1.0 the skin between strands starts taking colour as early as 20 and "
                "the brow loses its strand look from the first notch."))
    makeup_brow_gamma_lo: float = field(default=0.75, metadata=K(
        "Mày: chọn lọc ở mức kéo HẾT CỠ", 0.30, 2.00, step=0.05, group="Makeup",
        help="Cũng số mũ đó nhưng ở thanh = 100. Thấp hơn `gamma_hi` là có chủ ý: kéo hết cỡ thì "
             "da giữa sợi CŨNG phải ăn màu, nếu không mày thưa sẽ mãi thưa dù kéo tới đâu — đúng "
             "cây chì dặm mày thật, tô mạnh là lấp cả khoảng trống. Bằng `gamma_hi` là nửa trên "
             "của thanh chỉ còn tác dụng làm đậm chứ không làm đầy.",
        label_en="Brows: selectivity at FULL setting",
        help_en="The same exponent at slider 100. Deliberately lower than `gamma_hi`: at full "
                "strength the skin between strands must take colour too, otherwise a sparse brow "
                "stays sparse no matter how far you pull — exactly like a real brow pencil, where "
                "pressing harder fills the gaps. Equal to `gamma_hi` and the top half of the "
                "slider only deepens, never fills."))
    makeup_brow_tint: float = field(default=0.55, metadata=K(
        "Mày: mức kéo về màu đã chọn", 0.0, 1.0, step=0.05, group="Makeup",
        help="Bao nhiêu phần sắc a*/b* của sợi bị kéo về màu chì. 0 = chỉ làm đậm, giữ nguyên "
             "sắc mày gốc (an toàn tuyệt đối, và là thứ đúng cho ảnh chân dung nghiêm túc); 1 = "
             "sợi mang đúng sắc đã chọn, dùng khi cố ý đổi mày đen sang nâu.",
        label_en="Brows: pull toward the chosen colour",
        help_en="How much of the strands' a*/b* is pulled to the pencil colour. 0 only darkens "
                "and keeps the brow's own hue (perfectly safe, and the right answer for a "
                "straight portrait); 1 gives the strands exactly the chosen hue, for deliberately "
                "taking black brows to brown."))

    # ── Tạo khối có sắc (Highlight + Contour của tab Makeup) ───────────────────────────
    makeup_sculpt_hl_gain: float = field(default=0.13, metadata=K(
        "Bắt sáng: hệ số nâng sáng", 0.02, 0.40, step=0.01, group="Makeup",
        help="'Dodge bao nhiêu phần trăm độ sáng' ở thanh bắt sáng = 100, cùng đơn vị và cùng "
             "phép quy đổi ra L* với `sculpt_feature_gain` bên tab Portrait (xem đầu "
             "dodgeburn.py). Để thấp hơn bản Portrait một chút là có chủ ý: hai lớp CỘNG nhau "
             "khi bật cả hai, và trần cứng chỉ chặn phần của tab Makeup.",
        label_en="Highlighter: lift gain",
        help_en="'Dodge this fraction of the luminance' at highlighter slider 100 — the same "
                "unit and the same L* conversion as `sculpt_feature_gain` on the Portrait tab "
                "(see the head of dodgeburn.py). Deliberately a touch below the Portrait value: "
                "the two layers ADD when both are on, and the hard cap only limits the Makeup "
                "share."))
    makeup_sculpt_ct_gain: float = field(default=0.15, metadata=K(
        "Tạo khối: hệ số hạ sáng", 0.02, 0.40, step=0.01, group="Makeup",
        help="Vế burn của cặp trên: 'làm tối bao nhiêu phần trăm độ sáng' ở thanh tạo khối = "
             "100. Cao hơn vế dodge một chút vì mắt người đọc khối từ BÓNG rõ hơn từ sáng — "
             "cùng lý do `sculpt_contour_gain` bên Portrait cũng cao hơn `sculpt_feature_gain`.",
        label_en="Contour: darkening gain",
        help_en="The burn half of the pair: 'darken this fraction of the luminance' at contour "
                "slider 100. Slightly above the dodge half because the eye reads form from "
                "SHADOW more than from light — the same reason `sculpt_contour_gain` sits above "
                "`sculpt_feature_gain` on the Portrait tab."))
    makeup_sculpt_max_l: float = field(default=5.0, metadata=K(
        "Khối makeup: trần cứng mức dịch", 1.0, 12.0, step=0.5, unit="L*", group="Makeup",
        help="Rào chắn cuối: phần khối do TAB MAKEUP tạo ra không bao giờ dịch quá bấy nhiêu L*, "
             "bất kể hai núm hệ số vặn tới đâu. Kinh nghiệm thợ ảnh (ghi ở đầu dodgeburn.py): "
             "khối đẹp nằm trong 4–6 L*, quá 8 L* là thấy ngay 'được vẽ lên'. Rào này ĐỘC LẬP "
             "với `sculpt_max_l` của tab Portrait — hai lớp, hai trần, cộng lại vẫn kiểm soát "
             "được từng vế.",
        label_en="Makeup sculpt: hard shift cap",
        help_en="The last guard rail: the form created by the MAKEUP TAB never shifts more than "
                "this many L*, however far the two gain knobs are turned. Retoucher's rule (see "
                "the head of dodgeburn.py): good facial form lives within 4-6 L*, past 8 L* it "
                "instantly reads as painted on. This cap is INDEPENDENT of the Portrait tab's "
                "`sculpt_max_l` — two layers, two caps, each half still accountable."))
    makeup_sculpt_tint: float = field(default=0.35, metadata=K(
        "Khối makeup: mức kéo về sắc đã chọn", 0.0, 1.0, step=0.05, group="Makeup",
        help="Bao nhiêu phần sắc a*/b* của vùng sáng/tối bị kéo về màu bắt sáng / màu tạo khối. "
             "0 = thuần sáng-tối, tức đúng Sculpt bên Portrait và hai bảng màu trở thành đồ "
             "trang trí. Cao là phấn bắt sáng ngả vàng / bóng ngả lạnh thấy rõ; quá cao thì gò "
             "má vàng khè và viền hàm xám xanh, đọc ra là hai vệt màu chứ không phải ánh sáng.",
        label_en="Makeup sculpt: pull toward the chosen hues",
        help_en="How much of the lit/shaded areas' a*/b* is pulled to the highlighter and contour "
                "colours. 0 is pure light and shade — identical to Portrait Sculpt, making the "
                "two colour swatches decorative. High gives a visibly warm highlight and a cool "
                "shadow; too high and the cheekbones go yellow and the jawline grey-blue, reading "
                "as two smears of colour rather than as light."))

    # ── Kẻ mắt (05/09 — nhóm thứ mười của tab Makeup) ─────────────────────────────────
    # Năm núm engine của `makeup.liner_mask`/`_eyeliner`. Đơn vị IPD như mọi núm hình học của
    # tab: bề dày 0.020 IPD ≈ 1,3 mm trên một khuôn mặt IPD 65 mm — cỡ một nét gel kẻ mắt thật.
    makeup_liner_max: float = field(default=0.90, metadata=K(
        "Kẻ mắt: trần cường độ", 0.30, 1.00, step=0.02, group="Makeup",
        help="Alpha của phép ĐÈ Lab khi thanh kẻ mắt = 100. Dưới 1 có chủ ý: kẻ 100 % đặc là nét "
             "vẽ bằng bút bi, còn nét gel thật còn một chút chuyển sáng dọc bờ mi.",
        label_en="Eyeliner: intensity ceiling",
        help_en="Alpha of the Lab overlay at eyeliner slider 100. Deliberately below 1: a 100 % "
                "solid line is a ballpoint stroke, while a real gel line keeps a little shading "
                "along the lash line."))
    makeup_liner_width: float = field(default=0.026, metadata=K(
        "Kẻ mắt: bề dày nét ở đuôi", 0.006, 0.050, step=0.001, unit="ipd", group="Makeup",
        help="Bề dày nét tại KHOÉ NGOÀI (chỗ dày nhất), tính từ bờ mi lên. 0.026 IPD ≈ 1,7 mm "
             "trên mặt thật — một nét gel đậm; đo 05/09 ở khổ duyệt 900 px (IPD ≈ 115 px) thì "
             "0.020 chỉ còn 2 px và nét gần như biến mất sau cửa cấm lòng mắt. Dày quá thì "
             "thành dải phấn thứ hai chồng lên phấn mắt.",
        label_en="Eyeliner: line thickness at the tail",
        help_en="Thickness at the OUTER corner (the thickest point), measured up from the lash "
                "line. 0.020 IPD ≈ 1.3 mm on a real face — a gel line. Too thick and it becomes "
                "a second band stacked on the eyeshadow."))
    makeup_liner_taper: float = field(default=0.30, metadata=K(
        "Kẻ mắt: bề dày ở khoé trong (tỉ lệ)", 0.05, 1.00, step=0.05, unit="×", group="Makeup",
        help="Khoé TRONG dày bằng bấy nhiêu lần khoé ngoài. 1.0 = nét đều tăm tắp — cái vạch dán; "
             "thấp là nét mảnh dần về khoé trong như một cây kẻ đi trên mí thật.",
        label_en="Eyeliner: inner-corner thickness (ratio)",
        help_en="The INNER corner is this fraction as thick as the outer one. 1.0 is a perfectly "
                "even line — a stuck-on stripe; low tapers the line toward the inner corner the "
                "way a real pencil travels the lid."))
    makeup_liner_wing: float = field(default=0.12, metadata=K(
        "Kẻ mắt: đuôi dài nhất", 0.03, 0.30, step=0.01, unit="ipd", group="Makeup",
        help="Độ dài đuôi mắt khi thanh «Đuôi mắt» = 100, tính từ khoé ngoài theo tiếp tuyến bờ "
             "mi vuốt lên 28°. 0.12 IPD ≈ 8 mm — đuôi cat-eye vừa; dài quá thì đuôi chạm gò má "
             "hay đuôi mày.",
        label_en="Eyeliner: longest wing",
        help_en="Wing length at Wing slider 100, from the outer corner along the lash-line "
                "tangent tilted up 28°. 0.12 IPD ≈ 8 mm — a moderate cat-eye; longer and the wing "
                "reaches the cheekbone or the brow tail."))
    makeup_liner_feather: float = field(default=0.006, metadata=K(
        "Kẻ mắt: độ mềm biên nét", 0.002, 0.020, step=0.001, unit="ipd", group="Makeup",
        help="Nhỏ hơn hẳn phấn mắt (0.030) vì nét chỉ dày ~0.020 IPD: feather của phấn đặt lên "
             "nét này là nét biến mất. Mép DƯỚI của nét luôn sắc (bám bờ mi, lòng mắt cấm cứng) "
             "bất kể núm này; núm chỉ làm mềm mép TRÊN và đuôi.",
        label_en="Eyeliner: edge softness",
        help_en="Far smaller than eyeshadow (0.030) because the line is only ~0.020 IPD thick: "
                "the eyeshadow feather on this line makes it vanish. The LOWER edge is always "
                "crisp (hugging the lash line, the eye interior is hard-excluded) regardless of "
                "this knob; it softens only the TOP edge and the wing."))
    makeup_lid_occlude: float = field(default=1.0, metadata=K(
        "Mắt: cửa che chắn của tóc", 0.0, 1.0, step=0.05, group="Makeup",
        help="MK-03/G1 (18/09). Phần lớp TÓC được trừ khỏi mask phấn mắt VÀ kẻ mắt. Cả hai mask "
             "dựng bằng landmark nên tóc mái rủ qua mí — thứ nằm HẲN TRONG viền mặt — vẫn bị "
             "nhuộm và bị kẻ: đo trên ffhq_04100 là 39.69 % trọng số mask phấn nằm trên tóc, "
             "Δ đỉnh trên tóc 38.64/255. 1.0 = trừ trọn lớp tóc; 0 = TẮT, quay lại đường cũ TỪNG BIT "
             "(để so A/B). Cửa này dùng CÙNG ĐỊNH NGHĨA lớp tóc với nhuộm tóc "
             "(`makeup_hair_floor`), nên chỉnh sàn ấy là chỉnh cả hai — nhưng KHÔNG cùng một "
             "lượt tính: nhuộm tóc chạy segmenter trên cả khung, cửa này chạy trên mảnh cắt mặt, "
             "nên bật cả hai là trả tiền segmenter HAI lần. GIÁ ĐO 18/09 (demo_train_1): phấn "
             "mắt 100 đi từ 11.6 → 55.9 ms @1200 px, 93.8 → 164.7 ms @3000 px, và ở khổ xuất "
             "5464×8192 là 1459 → 1852 ms (370–396 ms/mặt, chỉ lượt đầu — sau đó memo). Hàng mi "
             "KHÔNG bị ăn: lớp tóc đọc 0.00 % trong giá đỡ nét kẻ trên sáu ảnh đối chứng. Không "
             "che được kính và bàn tay — xem `_eye_occluder`.",
        label_en="Eyes: hair occlusion gate",
        help_en="MK-03/G1 (18/09). How much of the HAIR layer is subtracted from the eyeshadow "
                "AND eyeliner masks. Both masks are built from landmarks, so a fringe falling "
                "over the lid — which sits WELL INSIDE the face outline — still gets tinted and "
                "inked: measured on ffhq_04100, 39.69 % of the eyeshadow mask weight lands on "
                "hair, peak Δ on hair 38.64/255. 1.0 subtracts the whole hair layer; 0 turns the gate "
                "OFF, restoring the old path BIT FOR BIT (for A/B). The gate shares its hair-layer "
                "DEFINITION with hair colouring (`makeup_hair_floor`), so changing that floor "
                "changes both — but not the same computation: hair colouring segments the whole "
                "frame while this gate segments the face crop, so turning on both pays the "
                "segmenter TWICE. Cost measured 18/09 (demo_train_1): eyeshadow 100 goes from "
                "11.6 → 55.9 ms at 1200 px, 93.8 → 164.7 ms at 3000 px, and at export size "
                "5464×8192 from 1459 → 1852 ms (370–396 ms per face, first render only — memoised "
                "afterwards). Lashes are NOT eaten: the hair layer reads 0.00 % inside the "
                "eyeliner support on six control photos. Glasses and hands are not covered — see "
                "`_eye_occluder`."))
    # ── MẮT (MK-03, 18/09) — bốn núm của «làm sáng lòng trắng» + «độ sáng mắt»; xem
    #    `makeup.sclera_mask` / `makeup._eye_enhance`. Spec gốc: «Dễ quá tay → giới hạn biên độ chặt».
    makeup_eye_white_chroma: float = field(default=0.50, metadata=K(
        "Mắt: trần khử ố lòng trắng", 0.10, 0.90, step=0.05, group="Makeup",
        help="Phần CHROMA dư (ố vàng, ngả đỏ) bị lấy đi khỏi lòng trắng khi thanh «Làm sáng lòng "
             "trắng» = 100. Sàn b* = +2 là sàn MỘT CHIỀU: phép này chỉ KÉO b* XUỐNG tới đó, không "
             "bao giờ xuống qua, và không bao giờ đẩy b* LÊN — nên mắt không thành hai viên sứ, mà "
             "chỗ lòng trắng vốn đã ngả xanh trong bóng mí (đo demo_train_1: b* phân vị 1 = −9.7) "
             "cũng không bị nhuộm vàng cho «đủ sàn». a* chỉ co 25 % nhịp ấy vì a* ở đây là MẠCH "
             "MÁU — xoá mạch máu là một công cụ khác, không thuộc nhóm này.",
        label_en="Eyes: sclera colour-cast ceiling",
        help_en="Share of excess CHROMA (yellow or red cast) removed from the sclera at Eye White "
                "= 100. The b* = +2 floor is ONE-WAY: the tool may only pull b* DOWN to it, never "
                "past it, and never pushes b* UP — so eyes never become two porcelain balls, and "
                "sclera that is already bluish in lid shadow (measured on demo_train_1: b* 1st "
                "percentile = −9.7) is not tinted yellow to «reach the floor». a* moves at only "
                "25 % of that rate because a* here is BLOOD VESSELS — removing those is a "
                "different tool, not part of this group."))
    makeup_eye_white_l: float = field(default=3.5, metadata=K(
        "Mắt: trần nâng sáng lòng trắng", 0.0, 8.0, step=0.5, unit="L*", group="Makeup",
        help="Mức CỘNG L* tối đa vào riêng lòng trắng khi thanh «Làm sáng lòng trắng» = 100. Cố ý "
             "chưa bằng nửa trần của răng (8.0): răng có thể trắng bóng, lòng trắng thì không — "
             "mắt người có mốc so tuyệt đối là «lòng trắng không bao giờ sáng hơn chỗ sáng nhất "
             "của da». Tiệm cận mềm về L* 96 nên đốm bắt sáng trong mắt không cháy.",
        label_en="Eyes: sclera brightness ceiling",
        help_en="Maximum L* ADDED to the sclera alone at Eye White = 100. Deliberately under half "
                "the teeth ceiling (8.0): teeth may look brilliantly white, sclera may not — the "
                "eye has an absolute reference, namely that the white is never brighter than the "
                "brightest skin. Approaches L* 96 softly so catchlights never burn."))
    makeup_eye_bright_l: float = field(default=6.0, metadata=K(
        "Mắt: trần độ sáng mắt", 0.0, 14.0, step=0.5, unit="L*", group="Makeup",
        help="Mức CỘNG L* tối đa trên CẢ khe mắt (lòng trắng + mống) khi thanh «Độ sáng mắt» = "
             "100. Cộng chứ không nhân nên vân mống và mạch máu giữ nguyên biên độ tương phản. "
             "Trên ~10 thì mống nhạt màu bắt đầu mất sắc và mắt đọc ra như chụp thiếu nét.",
        label_en="Eyes: eye brightness ceiling",
        help_en="Maximum L* ADDED across the whole eye aperture (sclera + iris) at Eye Brightness "
                "= 100. Additive rather than multiplicative, so iris texture and vessels keep "
                "their contrast. Above ~10 a pale iris starts losing its colour and the eye reads "
                "as softly focused."))
    makeup_eye_min_area: float = field(default=0.0015, metadata=K(
        "Mắt: diện tích lòng trắng tối thiểu", 0.0, 0.010, step=0.0005, unit="ipd²", group="Makeup",
        help="Diện tích lòng trắng (đơn vị IPD²) dưới mức này thì KHÔNG làm gì cả — mắt nhắm và "
             "mặt quá nhỏ rơi vào đó, và nâng sáng vài chục pixel nhiễu ở khe mi là làm sáng đúng "
             "cái khe mi. Đo 18/09: mắt nhắm demo_train_14 ra 0.0; mắt mở bình thường "
             "0.0046–0.0108. Cửa này KHÔNG bắt được mắt nheo hay mắt bị che: khe vẫn mở nên diện "
             "tích vẫn lớn (ffhq_16694 đo 0.0026–0.0057, tức CAO HƠN cả mắt mở của demo_train_1 "
             "0.0043) — hai ca ấy là việc của `makeup_eye_sclera_floor`. 0 = tắt cửa này.",
        label_en="Eyes: minimum sclera area",
        help_en="Sclera area (in IPD² units) below which NOTHING is done — closed eyes and very "
                "small faces land here, and lifting a few dozen noisy pixels in the lid slit "
                "simply brightens the slit. Measured 18/09: closed eye demo_train_14 gives 0.0; "
                "ordinary open eyes 0.0046–0.0108. This gate does NOT catch a squinting or "
                "occluded eye: the aperture is still open, so the area stays large (ffhq_16694 "
                "measures 0.0026–0.0057, i.e. ABOVE demo_train_1's genuinely open 0.0043) — those "
                "two cases belong to `makeup_eye_sclera_floor`. 0 disables this gate."))
    makeup_eye_sclera_floor: float = field(default=0.45, metadata=K(
        "Mắt: sàn sáng của lòng trắng", 0.0, 1.0, step=0.05, group="Makeup",
        help="CỬA TUYỆT ĐỐI của mặt nạ lòng trắng: chỗ sáng nhất trong khe mắt (phân vị 80) phải "
             "đạt ít nhất ngần này LẦN L* trung vị của da khuôn mặt, nếu không thì khe ấy KHÔNG "
             "có lòng trắng và cả bốn thanh mắt không làm gì. Lòng trắng là mặt phản xạ trắng "
             "nên nó luôn sáng theo ánh sáng của chính khuôn mặt đó; khe mắt nheo hay khe bị tóc "
             "che thì không. Đo 18/09 trên 15 khuôn mặt: lòng trắng thật 0.615–1.893, khe mắt "
             "nheo ffhq_16694 0.237–0.284 — 0.45 nằm giữa với lề 1.4× và 1.6×. Nâng cao là bỏ "
             "qua cả mắt mở trong bóng; 0 = tắt cửa, quay lại đường chỉ-tương-đối của bản đầu.",
        label_en="Eyes: sclera brightness floor",
        help_en="ABSOLUTE gate on the sclera mask: the brightest part of the eye aperture (80th "
                "percentile) must reach at least this MANY TIMES the face skin's median L*, "
                "otherwise the aperture holds no sclera and all four eye sliders do nothing. The "
                "sclera is a white reflecting surface, so it always tracks that face's own "
                "lighting; the slit of a squinting or hair-covered eye does not. Measured 18/09 "
                "over 15 faces: genuine sclera 0.615–1.893, squinting ffhq_16694 0.237–0.284 — "
                "0.45 sits between them with 1.4× and 1.6× margins. Raising it starts skipping "
                "open eyes in shadow; 0 disables the gate, back to the purely relative first "
                "version."))

    # ── Bóp mặt (MLS) ──────────────────────────────────────────────────────────────────
    mls_alpha: float = field(default=1.0, metadata=K(
        "MLS alpha", 0.5, 2.5, step=0.1, group="Bóp mặt",
        help="Số mũ của trọng số theo khoảng cách. Cao thì biến dạng bám sát điểm điều khiển hơn.",
        label_en="MLS alpha",
        help_en="Exponent of the distance weighting. Higher makes the warp hug the control points "
                "more tightly."))
    mls_grid: int = field(default=192, metadata=K(
        "Lưới tính displacement", 64, 512, step=32, unit="px", group="Bóp mặt",
        help="Tính trên lưới thô rồi nội suy lên full-res. Đủ mịn ở 192; cao hơn chỉ tốn thời gian.",
        label_en="Displacement grid size",
        help_en="Computed on a coarse grid, then interpolated to full res. 192 is fine enough; "
                "going higher only costs time."))
    oval_points: int = field(default=140, metadata=K(
        "Số điểm viền mặt sau khi làm dày", 60, 260, step=10, unit="px", group="Bóp mặt",
        help="Face mesh chỉ cho ~36 điểm trên đường viền — quá thô, kéo hàm sẽ ra viền gợn sóng. "
             "Nội suy spline lên chừng này mới mượt.",
        label_en="Face outline points after densifying",
        help_en="The face mesh gives only ~36 points on the outline — too coarse; pulling the jaw "
                "would give a wavy edge. Spline-interpolating up to about this many makes it "
                "smooth."))

    # ── Chống lộ ───────────────────────────────────────────────────────────────────────
    grain_match: float = field(default=0.85, metadata=K(
        "Tỉ lệ trả lại grain", 0.0, 1.5, step=0.05, group="Chống lộ",
        help="Nhân với lượng nhiễu đo được ở vùng KHÔNG bị xử lý. Vùng da mịn tuyệt đối nằm "
             "cạnh vùng nền còn nhiễu là dấu hiệu lộ liễu nhất — rõ hơn cả mất lỗ chân lông.",
        label_en="Grain return ratio",
        help_en="Multiplied by the noise measured in UNPROCESSED areas. Perfectly smooth skin "
                "sitting next to a still-noisy background is the most blatant giveaway there is — "
                "clearer than lost pores."))
    heal_khop_hat: float = field(default=1.0, metadata=K(
        "Khớp hạt vùng vá AI (0 = tắt)", 0.0, 1.0, step=1.0, group="Chống lộ",
        help="Sau khi AI (LaMa) vá — cọ AI, xoá vật thể nền — chỗ vá ra TRƠN hơn da/nền quanh "
             "vì mất hạt phim. Bật thì app đo phần hạt còn thiếu so với vành lân cận rồi rắc "
             "đúng phần đó (vùng đã đủ hạt nhận đúng 0, không rắc chồng). Đợt 6 · V4, "
             "Đại ca duyệt 24/08/2026.",
        label_en="AI patch grain match (0 = off)",
        help_en="After AI (LaMa) patches — AI brush, background object removal — the patch "
                "comes out SMOOTHER than the surrounding skin/backdrop because film grain is "
                "lost. When on, the app measures the grain deficit against the surrounding "
                "ring and adds back exactly that much (an already-grainy patch gets exactly "
                "0 — no double grain)."))


    # ── Tách tần số: ghép lại lớp high ─────────────────────────────────────────────────
    fs_high_max: float = field(default=0.35, metadata=K(
        "Giảm biên độ lớp high tối đa", 0.0, 0.6, step=0.01, group="Tách tần số",
        help="Mức hạ lớp high khi slider High Frequency = 100. Chặn ở 0.35 vì đây là núm DUY "
             "NHẤT có thể xoá lỗ chân lông.",
        label_en="Max high-layer reduction",
        help_en="How far the high layer drops when the High Frequency slider is at 100. Capped at "
                "0.35 because this is the ONLY knob that can erase pores."))
    fs_high_gamma: float = field(default=2.0, metadata=K(
        "Độ cong đường High Frequency", 1.0, 4.0, step=0.1, group="Tách tần số",
        help="PHI TUYẾN CÓ CHỦ Ý. Ở gamma 1.0 thì mặc định của Evoto (High=10) đã ăn 10% dải cao "
             "và năng lượng kết cấu tụt xuống 94.5% — dưới ngưỡng nghiệm thu. Ở 2.0, High=10 chỉ "
             "ăn 1%, còn High=100 vẫn đủ mạnh. Nửa dưới thanh trượt thành vùng an toàn.",
        label_en="High Frequency curve gamma",
        help_en="DELIBERATELY NONLINEAR. At gamma 1.0, Evoto's default (High=10) already eats 10% "
                "of the high band and texture energy drops to 94.5% — below the acceptance "
                "threshold. At 2.0, High=10 eats only 1% while High=100 stays strong enough. The "
                "lower half of the slider becomes a safe zone."))
    fs_low_neutral: float = field(default=50.0, metadata=K(
        "Điểm trung tính của Low Frequency", 10.0, 100.0, step=1.0, group="Tách tần số",
        help="Giá trị slider coi là ×1.0. Mặc định Evoto là 50.",
        label_en="Low Frequency neutral point",
        help_en="Slider value treated as ×1.0. Evoto's default is 50."))

    # ── Tách tần số: textured smoothing ────────────────────────────────────────────────
    fs_bilateral_radius: float = field(default=0.090, metadata=K(
        "Bán kính bilateral", 0.03, 0.20, unit="ipd", group="Tách tần số",
        help="PHẢI lớn hơn hẳn `fs_radius`: lớp low đã phẳng ở đúng bán kính đó rồi. Đo được: ở "
             "0.030 kéo hết cỡ chỉ đổi 0.19/255, ở 0.090 đổi 0.73/255.",
        label_en="Bilateral radius",
        help_en="MUST be well above `fs_radius`: the low layer is already flat at that radius. "
                "Measured: at 0.030 a full pull changes only 0.19/255, at 0.090 it changes "
                "0.73/255."))
    fs_bilateral_sigma: float = field(default=0.055, metadata=K(
        "Sigma màu của bilateral", 0.01, 0.20, group="Tách tần số",
        help="Chênh lệch màu bao nhiêu thì bilateral coi là BIÊN và không làm mịn qua. Đơn vị theo thang ảnh 0..1, nên 0.055 nghĩa là chênh 14/255.",
        label_en="Bilateral color sigma",
        help_en="How much color difference the bilateral treats as an EDGE it won't smooth "
                "across. In 0..1 image scale, so 0.055 means a difference of 14/255."))
    fs_bilateral_work: float = field(default=10.0, metadata=K(
        "Đường kính bilateral khi thu nhỏ", 6.0, 24.0, step=1.0, unit="px", group="Tách tần số",
        help="Chi phí bilateral tăng theo bình phương đường kính. Thu nhỏ rồi chở phần chênh "
             "lệch: đo được nhanh gấp 22 lần, lệch 0.097/255.",
        label_en="Bilateral working diameter",
        help_en="Bilateral cost grows with the square of the diameter. Downscale, then carry the "
                "difference back up: measured 22× faster, off by 0.097/255."))
    fs_textured_max: float = field(default=0.85, metadata=K(
        "Trọng số textured smoothing tối đa", 0.0, 1.0, step=0.05, group="Tách tần số",
        help="Trần của slider Textured Smoothing. Có trần vì bilateral bán kính lớn kéo hết cỡ sẽ làm da thành nhựa, và người dùng không có cách nào biết trước điểm đó ở đâu.",
        label_en="Max textured smoothing weight",
        help_en="Ceiling for the Textured Smoothing slider. It exists because a large-radius "
                "bilateral at full throw turns skin to plastic, and the user has no way of "
                "knowing in advance where that point is."))

    # ── Tách tần số: skin softening ────────────────────────────────────────────────────
    fs_soften_radius: float = field(default=0.055, metadata=K(
        "Bán kính skin softening", 0.02, 0.15, unit="ipd", group="Tách tần số",
        help="Lớn hơn `fs_radius` vì bước này làm mềm BỀ MẶT chứ không tách tần số — nó chạy sau khi lớp high đã cộng lại, nên phải với tới thang lớn hơn mới đổi được gì.",
        label_en="Skin softening radius",
        help_en="Larger than `fs_radius` because this step softens the SURFACE rather than "
                "separating frequencies — it runs after the high layer has been added back, so it "
                "must reach a larger scale to change anything."))
    fs_soften_eps: float = field(default=0.010, metadata=K(
        "Eps skin softening", 0.001, 0.05, step=0.001, group="Tách tần số",
        help="CỐ Ý lớn hơn `fs_guided_eps` một bậc — làm mềm cả vi tương phản, không chỉ mảng lớn.",
        label_en="Skin softening epsilon",
        help_en="DELIBERATELY an order of magnitude above `fs_guided_eps` — it softens "
                "micro-contrast too, not just large patches."))
    fs_soften_max: float = field(default=0.55, metadata=K(
        "Mức blend skin softening tối đa", 0.0, 1.0, step=0.05, group="Tách tần số",
        help="Trần của slider Skin Softening. Bước này CỐ Ý ăn cả vi tương phản, nên là núm nguy hiểm nhất trong nhóm — trần 0.55 giữ nó ở mức còn lùi lại được.",
        label_en="Max skin softening blend",
        help_en="Ceiling for the Skin Softening slider. This step INTENTIONALLY eats "
                "micro-contrast, making it the most dangerous knob in the group — the 0.55 cap "
                "keeps it at a level you can still back out of."))

    # ── Local contrast (Texture / Clarity — ngược chiều làm mịn) ───────────────────────
    fs_texture_radius: float = field(default=0.010, metadata=K(
        "Bán kính Texture", 0.004, 0.03, unit="ipd", group="Local contrast",
        help="Dải tần CAO — ăn vào lỗ chân lông và vân da.",
        label_en="Texture radius",
        help_en="The HIGH frequency band — bites into pores and skin grain."))
    fs_texture_gain: float = field(default=0.90, metadata=K(
        "Hệ số Texture", 0.0, 2.0, step=0.05, group="Local contrast",
        help="Texture ở +100 khuếch đại dải cao bao nhiêu lần. Trên 1.2 là bắt đầu thấy quầng sáng quanh lỗ chân lông, tức ảnh đọc ra là \"đã qua sharpen\".",
        label_en="Texture gain",
        help_en="How many times Texture at +100 amplifies the high band. Above 1.2, halos start "
                "showing around pores and the image reads as 'sharpened'."))
    #: THANG CHỈ CÓ SỐ LẺ — 3·5·7·9, không phải 2..9 bước 1.
    #:
    #: Gaussian bắt buộc kernel lẻ, nên `core.px()` kết bằng `| 1`. Hệ quả: một sàn CHẴN không
    #: tồn tại được — nó bị nống lên số lẻ kế tiếp. Đo ngày 01/08/2026: sàn 2→3, 4→5, 6→7, 8→9,
    #: tức tám nấc trên thang cũ chỉ cho BỐN sàn thật.
    #:
    #: Để nguyên thang 2..9 bước 1 thì cứ hai nấc mới có một nấc đổi được ảnh — người dùng kéo
    #: 2→3 hoặc 4→5 và không thấy gì xảy ra. Đó ĐÚNG là cái bẫy "vặn mà không đổi gì" mà chính
    #: núm này vừa được nối vào engine để chữa (01/08); chữa nửa vời còn tệ hơn không chữa.
    fs_texture_min_px: float = field(default=3.0, metadata=K(
        "Sàn bán kính Texture", 3.0, 9.0, step=2.0, unit="px", group="Local contrast",
        help="SÀN PIXEL CỨNG, và nó bắt buộc phải có. Ở IPD 91px (mặt nhỏ trong khung, rất hay "
             "gặp trên proxy) thì bán kính theo IPD ra đúng 1px, mà Gaussian kernel 1 là PHÉP "
             "ĐỒNG NHẤT — thanh trượt im lặng ở preview rồi lại có tác dụng khi export. Đo trước "
             "khi có sàn: Texture=+100 đổi 1.56/255 ở IPD 331 nhưng 0.00/255 ở IPD 91. "
             "Thang chỉ nhận SỐ LẺ vì Gaussian không có kernel chẵn.",
        label_en="Texture radius floor",
        help_en="A HARD PIXEL FLOOR, and it must exist. At IPD 91px (a small face in frame, very "
                "common on proxies) the IPD-based radius comes out at exactly 1px, and a Gaussian "
                "kernel of 1 is the IDENTITY — the slider goes silent in preview, then works "
                "again on export. Measured before the floor: Texture=+100 changed 1.56/255 at IPD "
                "331 but 0.00/255 at IPD 91. Odd values only — Gaussian has no even kernel."))
    fs_clarity_radius: float = field(default=0.060, metadata=K(
        "Bán kính Clarity", 0.02, 0.20, unit="ipd", group="Local contrast",
        help="Dải tần THẤP-TRUNG — ăn vào khối và độ 'dày' của da.",
        label_en="Clarity radius",
        help_en="The LOW-MID frequency band — bites into the form and 'thickness' of skin."))
    fs_clarity_eps: float = field(default=0.008, metadata=K(
        "Eps Clarity", 0.001, 0.05, step=0.001, group="Local contrast",
        help="Clarity dùng guided filter làm nền thay Gaussian để không sinh quầng sáng ở biên.",
        label_en="Clarity epsilon",
        help_en="Clarity uses a guided filter as its base instead of a Gaussian, so no bright "
                "halos form at edges."))
    fs_clarity_gain: float = field(default=0.55, metadata=K(
        "Hệ số Clarity", 0.0, 2.0, step=0.05, group="Local contrast",
        help="Clarity ở +100 khuếch đại dải thấp-trung bao nhiêu lần. Thấp hơn texture vì dải này mang KHỐI của khuôn mặt — đẩy mạnh là mặt trông bẹt và bẩn.",
        label_en="Clarity gain",
        help_en="How many times Clarity at +100 amplifies the low-mid band. Lower than Texture "
                "because this band carries the FORM of the face — push it hard and the face looks "
                "flat and dirty."))
    fs_crop_pad: float = field(default=0.55, metadata=K(
        "Nới vùng cắt quanh mặt", 0.3, 1.2, unit="ipd", group="Hiệu năng",
        help="PHẢI lớn hơn hẳn bán kính lọc lớn nhất cộng độ mềm biên mask, nếu không biên của "
             "hộp cắt sẽ lộ thành một đường trên má.",
        label_en="Face crop padding",
        help_en="MUST be well above the largest filter radius plus the mask feather, otherwise "
                "the crop-box boundary shows up as a line across the cheek."))
    fs_neck_pad: float = field(default=1.35, metadata=K(
        "Nới ĐÁY vùng cắt khi Neck bật", 0.55, 1.6, unit="ipd", group="Hiệu năng",
        help="Chỉ ĐÁY hộp cắt, và chỉ khi Neck Wrinkles > 0 — xem pipeline._crop_for. Ellipse cổ "
             "giải phẫu (masks.spec_for: tâm oval_bottom+0.55, bán kính 0.55, đuôi smoothstep "
             "1.2275×) tắt hẳn ở 1.225 IPD dưới cằm; 1.35 = 1.225 + feather body_skin 0.05 + lề "
             "gate 0.075. Đo 31/07: pad cố định 1.15 cho CẢ BỐN mép làm render tổ hợp thường "
             "(neck TẮT) chậm thêm 18–31% trên ba ảnh đo — vượt ngân sách, nên đáy nới ĐỘNG.",
        label_en="Crop bottom pad when Neck is on",
        help_en="Bottom edge only, and only while Neck Wrinkles > 0 — see pipeline._crop_for. "
                "The anatomical neck ellipse dies out 1.225 IPD below the chin; 1.35 adds the "
                "body-skin feather plus a gate margin. A fixed 1.15 pad on all four sides "
                "slowed regular (neck OFF) renders by 18-31%, hence the dynamic bottom."))

    # ── Tách tần số: KẾT CẤU BỀ MẶT (Matte / Satin / Dewy + Glossiness) ────────────────
    #
    # Mười núm dưới tầng bốn nút bề mặt. Chúng sống trong `freqsep._PENDING` từ trước và người
    # dùng KHÔNG chỉnh được: `freqsep._tk()` đọc qua `getattr(t, ...)` nhưng `EngineTuning`
    # không có trường nào trùng tên. Khai ở đây là nối xong, không sửa `freqsep.py`.
    #
    # ĐO TRƯỚC KHI NÂNG (demo_train_1/19/33 @1000px, preset Dewy + Glossiness 100, qua
    # `pipeline.apply` thật): mười núm đổi 1.378–49.983 px, max|Δ| 2.48–25.96/255. Không núm
    # nào ra 0 — cả mười đều là núm sống.
    surf_field_smooth: float = field(default=0.40, metadata=K(
        "Bề mặt: làm mượt trường sửa", 0.0, 1.5, step=0.05, unit="×", group="Tách tần số",
        help="Nhân với `fs_radius`. Trường sửa của bốn nút bề mặt được làm mượt bấy nhiêu TRƯỚC "
             "khi cộng/trừ vào ảnh, để phép cộng chỉ mang tần số thấp. Bỏ bước này (về 0) thì "
             "phép trừ BÀO MẤT LỖ CHÂN LÔNG đúng ở chỗ vừa xử lý — cùng bài học với "
             "`shine_field_smooth`. Nâng lên 1.0 đổi 1.378–3.431 px, max|Δ| 2.5–3.2/255.",
        label_en="Surface: correction-field smoothing",
        help_en="Multiplied by `fs_radius`. The four surface presets' correction field is blurred "
                "this much BEFORE being added or subtracted, so only low frequencies move. Turn "
                "it to 0 and the subtraction SCRAPES THE PORES off exactly where it just worked "
                "— same lesson as `shine_field_smooth`. Raising to 1.0 changes 1,378–3,431 px, "
                "max|Δ| 2.5–3.2/255."))
    surf_broad_radius: float = field(default=0.300, metadata=K(
        "Bề mặt: ranh giới đốm sáng rộng / hẹp", 0.10, 0.80, step=0.01, unit="ipd",
        group="Tách tần số",
        help="Ranh giới giữa đốm bắt sáng TOÈ (softbox lớn) và đốm bắt sáng GỌN (đèn nhỏ, nắng "
             "gắt) — chính là trục làm Satin khác Dewy. ĐO chứ không đoán: ở 0.10 biên độ lõi "
             "hẹp chỉ còn 0.8–2.3/255 nên Satin và Dewy chỉ lệch nhau 2.0/255 (dưới ngưỡng mắt "
             "thấy); ở 0.30 con số đó là 5.5–6.8/255 và hai bề mặt tách hẳn. 0.30 IPD ≈ 19 mm "
             "trên mặt người — đúng cỡ một mảng: sống mũi, một gò má, cằm. NẾU CHỤP NGOÀI NẮNG "
             "mà thấy Dewy quá tay thì đây là núm phải xem, không phải các nút bề mặt. Nới lên "
             "0.80 đổi 11.761–28.512 px, max|Δ| 9.9–13.3/255.",
        label_en="Surface: broad vs tight highlight boundary",
        help_en="The line between a SPREAD highlight (big softbox) and a TIGHT one (small lamp, "
                "hard sun) — the very axis that makes Satin differ from Dewy. MEASURED, not "
                "guessed: at 0.10 the tight-core amplitude is only 0.8–2.3/255, so Satin and "
                "Dewy differ by 2.0/255 (below what the eye resolves); at 0.30 that becomes "
                "5.5–6.8/255 and the two surfaces separate cleanly. 0.30 IPD ≈ 19 mm on a real "
                "face — the size of one facet: nose bridge, one cheekbone, the chin. IF SHOOTING "
                "IN HARD SUN and Dewy feels overdone, this is the knob to look at, not the "
                "surface buttons. Widening to 0.80 changes 11,761–28,512 px, max|Δ| 9.9–13.3/255.",
        ))
    surf_base_pct: float = field(default=60.0, metadata=K(
        "Bề mặt: phân vị 'da khuếch tán'", 30.0, 85.0, step=1.0, unit="%",
        group="Tách tần số",
        help="Mức sáng nào được coi là 'da bình thường, không bóng'. Phần vượt LÊN TRÊN mức này "
             "mới là phản xạ gương để bốn nút bề mặt tạo hình. Đo trên độ sáng ĐÃ TRỪ nền cục "
             "bộ, cùng con số với `shine_base_pct` vì cùng một câu hỏi vật lý. Hạ về 40 đổi "
             "22.608–38.584 px, max|Δ| 6.2–9.9/255 — hạ là coi nhiều da hơn là 'đang bóng'.",
        label_en="Surface: 'diffuse skin' percentile",
        help_en="Which brightness counts as 'ordinary, non-shiny skin'. Only what rises ABOVE it "
                "is the specular reflection the four surface buttons shape. Measured on "
                "locally-baselined brightness, and it shares its value with `shine_base_pct` "
                "because it answers the same physical question. Dropping to 40 changes "
                "22,608–38,584 px, max|Δ| 6.2–9.9/255 — lower means more skin is treated as shiny."))
    surf_top_pct: float = field(default=98.0, metadata=K(
        "Bề mặt: phân vị 'đỉnh bóng'", 85.0, 100.0, step=0.5, unit="%",
        group="Tách tần số",
        help="Mức sáng coi là ĐỈNH phản xạ gương CỦA CHÍNH ẢNH NÀY. Hiệu giữa nó và phân vị 'da "
             "khuếch tán' là BIÊN ĐỘ ĐO ĐƯỢC, và biên độ đó là ĐƠN VỊ mà bốn nút bề mặt dùng — "
             "nhờ vậy Matte trên ảnh đèn dịu và Matte trên ảnh đèn gắt đều ra đúng cường độ. Hạ "
             "về 90 đổi 14.241–22.613 px, max|Δ| 10.6–11.6/255.",
        label_en="Surface: 'specular peak' percentile",
        help_en="The brightness taken as THIS IMAGE'S specular peak. Its distance from the "
                "diffuse-skin percentile is the MEASURED amplitude, and that amplitude is the "
                "UNIT the four surface buttons work in — which is why Matte lands the same on a "
                "soft-lit and a hard-lit frame. Dropping to 90 changes 14,241–22,613 px, max|Δ| "
                "10.6–11.6/255."))
    surf_gloss_span: float = field(default=0.75, metadata=K(
        "Bề mặt: tầm với của thanh Glossiness", 0.0, 1.5, step=0.05, unit="×",
        group="Tách tần số",
        help="Thanh Glossiness kéo được bao xa quanh mức danh định của nút bề mặt đang chọn. Về "
             "0 là thanh Glossiness CÂM HẲN — nút bề mặt vẫn chạy nhưng thanh không còn tác "
             "dụng. Hạ về 0.30 đổi 6.595–18.293 px, max|Δ| 4.4–4.9/255.",
        label_en="Surface: Glossiness slider reach",
        help_en="How far the Glossiness slider can pull either side of the chosen surface "
                "preset's nominal level. At 0 the Glossiness slider goes COMPLETELY DEAD — the "
                "preset still applies but the slider stops doing anything. Dropping to 0.30 "
                "changes 6,595–18,293 px, max|Δ| 4.4–4.9/255.",
        ))
    surf_base_radius: float = field(default=1.20, metadata=K(
        "Bề mặt: cỡ vùng 'da bình thường ở chỗ này'", 0.40, 3.00, step=0.05, unit="ipd",
        group="Tách tần số",
        help="Bán kính của trường 'da bình thường Ở CHỖ NÀY'. Bị kẹp giữa hai thang ĐÃ ĐO: phải "
             "lớn hơn hẳn đốm bắt sáng (0.30 ipd) nếu không chính đốm sáng kéo nền lên và bước "
             "này tự triệt tiêu; phải nhỏ hơn hẳn bề ngang khuôn mặt (≈2.5 ipd) nếu không nó "
             "không bám nổi ánh sáng chia đôi mặt. Quét 4 ảnh (tỉ số miễn nhiễm với đèn chia đôi "
             "mặt, 1.00 là hoàn hảo): 0.60→1.33 · 0.90→1.38 · 1.20→1.36 · 1.60→1.61 · 2.40→2.02 "
             "· 4.00→3.12. Hạ về 0.50 đổi 17.526–30.310 px, max|Δ| 22.7–26.0/255.",
        label_en="Surface: size of the 'normal skin here' field",
        help_en="Radius of the 'what normal skin looks like HERE' field. Bracketed by two "
                "MEASURED scales: it must be well above the highlight lobe (0.30 ipd) or the "
                "highlight itself lifts the baseline and the step cancels itself out; and well "
                "below face width (≈2.5 ipd) or it cannot track light that splits the face. "
                "Swept over 4 images (immunity ratio to split lighting, 1.00 is perfect): "
                "0.60→1.33 · 0.90→1.38 · 1.20→1.36 · 1.60→1.61 · 2.40→2.02 · 4.00→3.12. Dropping "
                "to 0.50 changes 17,526–30,310 px, max|Δ| 22.7–26.0/255.",
        ))
    surf_head_pct: float = field(default=98.0, metadata=K(
        "Bề mặt: khoảng dự phòng dưới trắng", 80.0, 100.0, step=0.5, unit="%",
        group="Tách tần số",
        help="Giữ lại bao nhiêu khoảng trống dưới mức trắng để Dewy không ĐỐT CHÁY vùng sáng. "
             "Khoảng trống được đo trên chính ảnh này chứ không phải một tỉ lệ cố định. Đo mức "
             "tăng tỉ lệ pixel da chạm trần sau Dewy (4 ảnh): tắt dự phòng → +1,50 điểm % · p90 "
             "→ +0,53 · p98 → +0,05 · p99,5 → −0,08. 98 là phân vị thấp nhất còn giữ mức tăng "
             "dưới 0,1 điểm %. Hạ về 90 đổi 5.048–7.159 px, max|Δ| 2.9–5.3/255.",
        label_en="Surface: headroom below clipping",
        help_en="How much room is kept below white so Dewy cannot BLOW OUT the highlights. The "
                "headroom is measured on this very image rather than fixed as a ratio. Measured "
                "increase in clipped skin pixels after Dewy (4 images): headroom off → +1.50 pp "
                "· p90 → +0.53 · p98 → +0.05 · p99.5 → −0.08. 98 is the lowest percentile that "
                "keeps the increase under 0.1 pp. Dropping to 90 changes 5,048–7,159 px, max|Δ| "
                "2.9–5.3/255."))
    surf_field_ipd: float = field(default=320.0, metadata=K(
        "Bề mặt: IPD của lưới tính", 80.0, 640.0, step=20.0, unit="px",
        group="Tách tần số",
        help="Bước bề mặt tính trường sửa ở lưới mà khuôn mặt chỉ còn ngần này pixel giữa hai "
             "mắt, rồi phóng lên — đó là thứ giữ cho kết quả trên ảnh duyệt và trên ảnh xuất "
             "GIỐNG NHAU, và giữ cho một kernel 0.30 IPD ở ảnh 45 MP không thành 1.200 px. "
             "ĐÂY LÀ NÚM ĐỔI KẾT QUẢ, không phải núm hiệu năng thuần: hạ về 40 đổi "
             "14.481–27.291 px, max|Δ| 10.1–18.5/255 — tức mất chi tiết thấy rõ.",
        label_en="Surface: working-grid IPD",
        help_en="The surface step computes its correction field on a grid where the face is only "
                "this many pixels between the eyes, then upsamples — that is what keeps preview "
                "and export IDENTICAL, and what stops a 0.30 IPD kernel from becoming 1,200 px "
                "on a 45 MP frame. THIS KNOB CHANGES THE RESULT, it is not purely a speed knob: "
                "dropping to 40 changes 14,481–27,291 px, max|Δ| 10.1–18.5/255 — clearly lost "
                "detail.",
        ))
    surf_smooth_radius: float = field(default=0.060, metadata=K(
        "Bề mặt: cỡ mảng loang được làm đều", 0.02, 0.20, step=0.005, unit="ipd",
        group="Tách tần số",
        help="Cỡ của thứ được coi là 'mảng loang sắc độ' — vùng làm da đọc ra SẦN dù lỗ chân "
             "lông không liên quan. Trùng `fs_clarity_radius` CÓ CHỦ Ý: đây chính là phép "
             "negative-clarity đã kiểm chứng, chỉ khác chỗ gọi. Nới lên 0.15 đổi 24.294–49.983 "
             "px, max|Δ| 2.6–3.2/255 — nới là bắt đầu ăn vào khối sáng-tối thật của khuôn mặt.",
        label_en="Surface: size of the blotches being evened",
        help_en="The scale of what counts as a 'tonal blotch' — the thing that makes skin read "
                "as ROUGH even where pores are not involved. It deliberately matches "
                "`fs_clarity_radius`: this IS the proven negative-clarity operation, only called "
                "from elsewhere. Widening to 0.15 changes 24,294–49,983 px, max|Δ| 2.6–3.2/255 — "
                "wider starts eating the real light-and-shade of the face."))
    surf_smooth_eps: float = field(default=0.008, metadata=K(
        "Bề mặt: bám cạnh khi làm đều", 0.001, 0.060, step=0.001, group="Tách tần số",
        help="Phép làm đều bám cạnh chặt tới đâu. Nhỏ là bám sát chân tóc và đường hàm, không "
             "sinh quầng sáng dọc chúng; lớn là làm đều tay hơn nhưng bắt đầu để lại QUẦNG dọc "
             "chân tóc và cạnh hàm — đúng lý do bước này dùng guided filter chứ không dùng "
             "Gaussian. Nâng lên 0.05 đổi 6.682–8.662 px, max|Δ| 3.1–4.1/255.",
        label_en="Surface: edge-awareness while evening",
        help_en="How tightly the evening pass hugs edges. Small hugs the hairline and jaw with no "
                "halo along them; large evens more uniformly but starts leaving a HALO down the "
                "hairline and jaw — precisely why this step uses a guided filter and not a "
                "Gaussian. Raising to 0.05 changes 6,682–8,662 px, max|Δ| 3.1–4.1/255."))

    # ── Khuyết điểm: bổ sung ───────────────────────────────────────────────────────────
    detect_ipd: float = field(default=320.0, metadata=K(
        "IPD chuẩn khi dò đốm", 160.0, 640.0, step=20.0, unit="px", group="Khuyết điểm",
        help="Bước dò luôn chạy ở IPD này rồi quy toạ độ về ảnh gốc, để tập đốm dò được trên "
             "proxy và trên ảnh xuất là MỘT. Nâng từ 200 lên 320: ở 200 thì diện tích đốm nhỏ "
             "nhất chỉ còn ~2 pixel, tức sát sàn lượng tử hoá, và tập đốm đổi giữa hai độ phân giải.",
        label_en="Detection reference IPD",
        help_en="Detection always runs at this IPD, then maps coordinates back to the original, "
                "so the spot set found on the proxy and on the export is ONE AND THE SAME. Raised "
                "from 200 to 320: at 200 the smallest spot area is down to ~2 pixels — right at "
                "the quantization floor — and the spot set changes between the two resolutions."))
    blob_ring_in: float = field(default=2.5, metadata=K(
        "Vành so màu — mép trong", 1.5, 4.0, step=0.1, unit="×", group="Khuyết điểm",
        help="Nhân với bán kính đốm. Không cho vành bắt đầu sát đốm: đo được ở 1.9× thì vành vẫn "
             "nằm trong quầng mờ của chính đốm và chênh lệch màu tụt đi một phần ba.",
        label_en="Color-reference ring — inner edge",
        help_en="Multiplied by the spot radius. The ring must not start right at the spot: "
                "measured at 1.9× it still sits inside the spot's own blur halo and the color "
                "difference drops by a third."))
    blob_ring_out: float = field(default=4.5, metadata=K(
        "Vành so màu — mép ngoài", 2.5, 8.0, step=0.1, unit="×", group="Khuyết điểm",
        help="Đi cùng mép trong. Vành quá rộng thì lấn sang vùng da có sắc độ khác (gò má sang thái dương) và màu nền so sánh không còn đại diện cho quanh cái đốm nữa.",
        label_en="Color-reference ring — outer edge",
        help_en="Goes with the inner edge. Too wide a ring reaches into skin of a different tone "
                "(cheek into temple) and the reference color no longer represents the spot's "
                "surroundings."))
    freckle_b_bias: float = field(default=1.8, metadata=K(
        "Ngưỡng b* của tàn nhang", 0.0, 8.0, step=0.1, group="Khuyết điểm",
        help="b* là trục vàng-lam; melanin đẩy nó lên. Dưới ngưỡng này mà a* cũng không cao thì chỉ là đốm tối chung chung, không quy được về tàn nhang.",
        label_en="Freckle b* threshold",
        help_en="b* is the yellow-blue axis; melanin pushes it up. Below this threshold, with a* "
                "not high either, it's just a generic dark spot that can't be classified as a "
                "freckle."))
    blob_snr: float = field(default=1.5, metadata=K(
        "Tỉ số tín hiệu / độ gợn da", 0.5, 4.0, step=0.1, unit="×", group="Khuyết điểm",
        help="Đốm phải nổi hơn độ gợn của chính vùng da quanh nó bấy nhiêu lần mới được tính.",
        label_en="Spot-to-skin-ripple ratio",
        help_en="A spot must stand out above the ripple of its own surrounding skin by this many "
                "times to count."))
    blemish_high_suppress: float = field(default=0.55, metadata=K(
        "Hạ kết cấu bên trong đốm", 0.0, 1.0, step=0.05, group="Khuyết điểm",
        help="0 = giữ nguyên bề mặt sần của nốt ruồi.",
        label_en="Texture suppression inside spots",
        help_en="0 = keep the bumpy surface of moles untouched."))

    # ── Khuyết điểm: BẢY NÚM ẨN (đợt 3) ────────────────────────────────────────────────
    #
    # Bảy núm này sống trong bảng `blemish._FALLBACK` từ trước và người dùng KHÔNG chỉnh được:
    # `blemish._t()` đọc chúng qua `getattr(t, ...)`, nhưng `EngineTuning` không có trường nào
    # trùng tên nên nó luôn rơi về hằng số. Khai ở đây là nối xong — không sửa `blemish.py`.
    #
    # Núm thứ tám `lab_quant` CỐ Ý KHÔNG lên: đo trên 3 ảnh, vặn 0.3 → 1.0 đổi ĐÚNG 0 px cả ba
    # (chỉ tới 20.0 — một giá trị vô nghĩa với một sàn lượng tử 8-bit — mới thấy 133–656 px).
    # Nó là một SÀN CHỐNG CHIA-CHO-0, không phải một mức khẩu vị; để nó lên bảng là mời người
    # dùng vặn một thanh không có tác dụng. Lý do đã ghi tại chỗ khai trong `blemish.py`.
    blob_scales: float = field(default=3.0, metadata=K(
        "Số tầng dò đốm", 1.0, 6.0, step=1.0, unit="tầng", group="Khuyết điểm",
        help="Bộ dò soi ảnh ở mấy cỡ đốm khác nhau. Dải cỡ KHÔNG phải núm riêng — nó đã suy từ "
             "`blob_min`/`blob_max`; núm này chỉ nói chia dải đó thành mấy bậc. Nhiều tầng thì "
             "đốm cỡ trung gian ít lọt hơn, nhưng mỗi tầng là thêm một lượt lọc trên cả vùng "
             "da. Hạ về 1 tầng đổi 175–540 px, max|Δ| 18.1–35.6/255 trên 3 ảnh — tức đốm bị "
             "bỏ sót hoặc bắt thêm thấy rõ.",
        label_en="Spot-detection scale count",
        help_en="How many spot sizes the detector looks at. The size RANGE is not a separate "
                "knob — it already follows `blob_min`/`blob_max`; this only says how many steps "
                "that range is cut into. More scales means fewer in-between sizes slip through, "
                "but each scale is another filter pass over the whole skin area. Dropping to 1 "
                "changes 175–540 px, max|Δ| 18.1–35.6/255 across 3 images — visibly different "
                "spots found or missed."))
    blob_sigma_k: float = field(default=6.0, metadata=K(
        "Ngưỡng dò trên nền gợn da", 3.0, 10.0, step=0.5, unit="×", group="Khuyết điểm",
        help="Một chỗ phải nổi hơn ĐỘ GỢN đo được của chính vùng da đó bấy nhiêu lần mới bị gọi "
             "là khuyết điểm — nên nó tự đúng trên da sẫm (dải sáng bị nén) lẫn ảnh ISO cao. "
             "Hạ là bắt nhiều hơn và bắt nhầm nhiều hơn; nâng là bỏ sót đốm mờ. Đo trên bộ tổn "
             "thương tổng hợp (bắt đúng / số đốm dò được, ảnh gốc có 130): 4.5 → 92%/230 · "
             "5.5 → 95%/154 · 6.0 → 94%/131 · 6.5 → 94%/114. Vặn về 3.0 đổi 852–1.547 px.",
        label_en="Detection threshold over skin ripple",
        help_en="A spot must stand above the MEASURED ripple of its own skin area by this factor "
                "to count — which is why it holds on dark skin (compressed tonal range) and on "
                "high-ISO frames alike. Lower catches more, and more wrongly; higher misses "
                "faint spots. Measured on the synthetic lesion set (recall / spots found, the "
                "untouched frame yields 130): 4.5 → 92%/230 · 5.5 → 95%/154 · 6.0 → 94%/131 · "
                "6.5 → 94%/114. Turning it to 3.0 changes 852–1,547 px."))
    blob_dE_floor: float = field(default=1.0, metadata=K(
        "Sàn tuyệt đối của độ lệch màu", 0.2, 4.0, step=0.1, unit="ΔE", group="Khuyết điểm",
        help="Dù nền da có phẳng tới đâu, một chỗ vẫn phải lệch màu ít nhất bấy nhiêu ΔE mới "
             "được tính. 1.0 ΔE chính là mức 'vừa đủ nhìn thấy' mà không gian màu CIELAB được "
             "thiết kế để bằng — một hằng số của thị giác, không phải của buổi chụp. Chỉ có tác "
             "dụng trên ảnh đã khử nhiễu mạnh: thiếu nó thì ngưỡng thích nghi tụt về 0 và TỪNG "
             "LỖ CHÂN LÔNG thành khuyết điểm. Nâng lên 6.0 đổi 271–663 px, max|Δ| tới 50/255.",
        label_en="Absolute colour-difference floor",
        help_en="However flat the skin is, a spot must still differ by at least this many ΔE to "
                "count. 1.0 ΔE is exactly the 'just noticeable' step CIELAB was designed to "
                "equal — a constant of vision, not of this shoot. It only bites on heavily "
                "denoised frames: without it the adaptive threshold collapses to 0 and EVERY "
                "PORE becomes a blemish. Raising to 6.0 changes 271–663 px, max|Δ| up to 50/255."))
    blob_contrast_ref: float = field(default=0.020, metadata=K(
        "Mốc quy chiếu của thanh Contrast đốm", 0.005, 0.060, step=0.001,
        group="Khuyết điểm",
        help="Mốc để núm `blob_contrast` trở thành ĐỘ NHẠY TƯƠNG ĐỐI: tỉ số hai số đó bằng 1.0 "
             "khi `blob_contrast` để nguyên, bằng 0.5 khi người dựng preset hạ nó một nửa. Nhờ "
             "vậy núm cũ vẫn lái được bộ dò mới mà không mang theo một giá trị tuyệt đối đã lỗi "
             "thời. NÂNG núm này = LÀM NHẠY HƠN (mẫu số lớn hơn ⇒ tỉ số nhỏ hơn ⇒ ngưỡng thấp "
             "hơn) — chiều ngược với trực giác, nên đọc kỹ. Nâng lên 0.06 đổi 1.412–1.781 px.",
        label_en="Reference point for the spot Contrast slider",
        help_en="The anchor that turns `blob_contrast` into RELATIVE sensitivity: their ratio is "
                "1.0 with `blob_contrast` untouched and 0.5 when a preset halves it. That lets "
                "the old slider still steer the new detector without carrying a stale absolute "
                "value. RAISING this makes detection MORE sensitive (bigger denominator ⇒ "
                "smaller ratio ⇒ lower threshold) — the opposite of the obvious reading, so read "
                "twice. Raising to 0.06 changes 1,412–1,781 px."))
    pustule_lift: float = field(default=2.0, metadata=K(
        "Ngưỡng nhận đầu mụn mủ", 0.0, 6.0, step=0.1, unit="×", group="Khuyết điểm",
        help="Lõi phải sáng hơn vành da quanh nó bấy nhiêu LẦN độ gợn của chính vành thì mới "
             "được gọi là mụn mủ (đầu trắng). So với độ gợn chứ không với một mức sáng tuyệt "
             "đối — đó là điều làm nó đúng trên mọi tông da. Thấp quá thì bóng dầu và vệt bắt "
             "sáng bị gọi là mụn; cao quá thì đầu trắng nhạt bị bỏ sót. Đo: hạ về 0 đổi 68 px "
             "(max|Δ| 12.85/255) trên demo_train_33, và ĐÚNG 0 px trên demo_train_1 và 19 — hai "
             "khuôn mặt đó không có đầu mụn nào nằm ở vùng ranh giới.",
        label_en="Pustule (whitehead) detection threshold",
        help_en="The core must be brighter than the surrounding skin ring by this many times the "
                "ring's own ripple before it counts as a pustule. Measured against ripple, not "
                "an absolute brightness — which is what makes it hold across skin tones. Too low "
                "and oil sheen or a highlight gets called acne; too high and pale whiteheads are "
                "missed. Measured: dropping to 0 changes 68 px (max|Δ| 12.85/255) on "
                "demo_train_33 and EXACTLY 0 px on demo_train_1 and 19 — neither of those faces "
                "has a borderline whitehead."))
    haem_ratio: float = field(default=1.5, metadata=K(
        "Ranh giới mụn viêm / tàn nhang", 0.5, 5.0, step=0.1, unit="×", group="Khuyết điểm",
        help="Ranh giới giữa 'đỏ vì máu' (mụn viêm) và 'nâu vì melanin' (tàn nhang, nốt ruồi) — "
             "quyết định một đốm chịu thanh Acne hay thanh Freckle. Đo trên dải tông da L*42–74: "
             "hemoglobin cho tỉ số 2.47–4.11, melanin cho 0.82–0.92, nên 1.5 nằm giữa hai dải "
             "với biên rộng cả hai phía. HẠ xuống thì nốt ruồi nâu bị kéo sang phía mụn và bị "
             "xoá theo thanh Acne; NÂNG lên thì mụn viêm sẫm bị coi là tàn nhang. Đo: hạ về 0 "
             "đổi 47 px (max|Δ| 18.36/255) trên demo_train_33, ĐÚNG 0 px trên ảnh 1 và 19.",
        label_en="Inflamed-acne vs freckle boundary",
        help_en="The line between 'red from blood' (inflamed acne) and 'brown from melanin' "
                "(freckles, moles) — it decides whether a spot obeys the Acne slider or the "
                "Freckle slider. Measured across L*42–74 skin tones: haemoglobin gives 2.47–4.11, "
                "melanin 0.82–0.92, so 1.5 sits between the two with wide margin either side. "
                "LOWER pulls brown moles onto the acne side, where the Acne slider erases them; "
                "HIGHER makes dark inflamed acne read as a freckle. Measured: dropping to 0 "
                "changes 47 px (max|Δ| 18.36/255) on demo_train_33, EXACTLY 0 px on images 1 "
                "and 19."))
    blob_prominence: float = field(default=0.0, metadata=K(
        "Độ nổi tối thiểu so với hướng sáng nhất", -2.0, 8.0, step=0.5, unit="L*",
        group="Khuyết điểm",
        help="Lõi đốm phải tối hơn CUNG SÁNG NHẤT của vành bấy nhiêu độ sáng. 0.0 nghĩa là 'phải "
             "là một chỗ trũng thật, tối hơn vành ở MỌI hướng'. Đo trên hai ảnh tàn nhang "
             "(demo_train_19/17): đốm thật nằm +3.5..+7.8, còn bóng cánh mũi / sống mũi / nhân "
             "trung / mí và vật che nằm −8.0..+3.1 — hai phân bố chỉ chờm nhau trong dải 0..+3, "
             "nên 0.0 là mốc DUY NHẤT không phải nếm. Nâng lên 3.0 đổi 24–122 px trên 3 ảnh.",
        label_en="Minimum prominence against the brightest direction",
        help_en="The spot core must be darker than the BRIGHTEST arc of its ring by this much. "
                "0.0 means 'must be a genuine dip, darker than the ring in EVERY direction'. "
                "Measured on two freckled frames (demo_train_19/17): real spots land at "
                "+3.5..+7.8 while nostril-wing shadow, nose bridge, philtrum, eyelid and "
                "occluders land at −8.0..+3.1 — the two distributions only overlap in 0..+3, "
                "which makes 0.0 the ONE value nobody had to taste-test. Raising to 3.0 changes "
                "24–122 px across 3 images."))

    # ── Nếp nhăn: bổ sung ──────────────────────────────────────────────────────────────
    wrinkle_sigma_min_px: float = field(default=0.6, metadata=K(
        "Sàn sigma Frangi", 0.4, 2.0, step=0.1, unit="px", group="Nếp nhăn",
        help="Dưới ~0.6px thì đạo hàm Gaussian bậc hai chỉ còn là nhiễu lượng tử hoá.",
        label_en="Frangi sigma floor",
        help_en="Below ~0.6px the second-order Gaussian derivative is nothing but quantization "
                "noise."))
    wrinkle_band_lo: float = field(default=4.0, metadata=K(
        "Cạnh dưới dải tần trung", 1.5, 10.0, step=0.5, unit="×", group="Nếp nhăn",
        help="Nhân với sigma lớn nhất. Ranh giới giữa 'nếp nhăn' và 'khối sáng tối của mặt'.",
        label_en="Mid-band lower edge",
        help_en="Multiplied by the largest sigma. The boundary between 'wrinkles' and 'the "
                "light-and-shade form of the face'."))
    wrinkle_ridge_grow: float = field(default=2.0, metadata=K(
        "Nở bản đồ ridge", 0.0, 5.0, step=0.5, unit="×", group="Nếp nhăn",
        help="Nhân với sigma Frangi lớn nhất. Nở ra để phủ cả hai mép của nếp nhăn, không chỉ đáy rãnh — không nở thì giảm xong còn viền sáng hai bên, nhìn ra ngay.",
        label_en="Ridge map dilation",
        help_en="Multiplied by the largest Frangi sigma. Dilated to cover both banks of the "
                "wrinkle, not just the groove floor — without it, reduction leaves a bright rim "
                "on either side that reads instantly."))
    wrinkle_ridge_feather: float = field(default=1.0, metadata=K(
        "Làm mềm bản đồ ridge", 0.0, 4.0, step=0.5, unit="×", group="Nếp nhăn",
        help="Nhân với sigma Frangi lớn nhất. Biên cứng của bản đồ ridge sẽ hiện thành vệt có cạnh trên da; đây là thứ làm nó tan dần.",
        label_en="Ridge map feather",
        help_en="Multiplied by the largest Frangi sigma. A hard ridge-map boundary shows up as a "
                "hard-edged streak on skin; this is what fades it out."))

    # ── Dodge & Burn: bổ sung ──────────────────────────────────────────────────────────
    even_knee: float = field(default=10.0, metadata=K(
        "Ngưỡng mảng loang", 3.0, 25.0, step=0.5, group="Dodge & Burn",
        help="Đơn vị L*. Lệch dưới ngưỡng này coi là mảng loang cần làm đều; trên ngưỡng coi là "
             "khối sáng của khuôn mặt và phải giữ.",
        label_en="Blotch threshold",
        help_en="In L*. Deviations below this threshold count as blotches to even out; above it "
                "they count as the face's tonal form and must be kept."))
    even_base_radius: float = field(default=0.55, metadata=K(
        "Bán kính nền của Even", 0.2, 1.2, unit="ipd", group="Dodge & Burn",
        help="Thang đo của ÁNH SÁNG trên mặt — cỡ nửa bề ngang khuôn mặt.",
        label_en="Even base radius",
        help_en="The scale of LIGHT across the face — about half the face's width."))
    even_keep_light: float = field(default=0.85, metadata=K(
        "Giữ lại khối sáng của đèn", 0.0, 1.0, step=0.05, group="Dodge & Burn",
        help="Bao nhiêu phần khối sáng-tối của ĐÈN được giữ lại. 0 là làm phẳng tuyệt đối — mất hết chiều sâu, mặt thành hình cắt giấy. Chỉ mảng loang mới đáng xoá.",
        label_en="Preserve lighting form",
        help_en="How much of the LIGHTING's light-and-shade form is kept. 0 flattens absolutely — "
                "all depth gone, the face becomes a paper cutout. Only blotches deserve erasing."))
    sculpt_blur: float = field(default=0.55, metadata=K(
        "Làm mềm lớp tạo khối", 0.2, 1.2, unit="ipd", group="Dodge & Burn",
        help="Đủ mềm để ra ÁNH SÁNG chứ không ra vệt.",
        label_en="Sculpt layer softening",
        help_en="Soft enough to read as LIGHT, not as painted streaks."))
    sculpt_nose_side: float = field(default=0.45, metadata=K(
        "Bề rộng dải tối cạnh mũi", 0.1, 1.0, step=0.05, unit="×", group="Dodge & Burn",
        help="Nhân với bề rộng mũi. Dải quá rộng thì bóng chạy lên gò má thành hai vệt bẩn; quá hẹp thì thành đường kẻ chì thay vì bóng đổ.",
        label_en="Nose-side shading width",
        help_en="Multiplied by the nose width. Too wide and the shadow climbs onto the cheeks as "
                "two dirty streaks; too narrow and it becomes a pencil line instead of a cast "
                "shadow."))
    sculpt_max_l: float = field(default=6.0, metadata=K(
        "Trần lệch L* của tạo khối", 2.0, 15.0, step=0.5, group="Dodge & Burn",
        help="TRẦN CỨNG. Vượt qua đây là ra mặt trang điểm sân khấu.",
        label_en="Sculpting L* ceiling",
        help_en="HARD CEILING. Go past it and you get stage-makeup contouring."))

    # ── Ánh sáng 3D (05/09) ────────────────────────────────────────────────────────────
    # Bốn hằng của `relight.py` lên núm. Mặc định TRÙNG SỐ với hằng số bên ấy (`NOI_KHOI`,
    # `MEM_TOI_DA`, `CUONG_TOI_DA`, `NANG_TOI_DA`) — `relight._knob` đọc núm khi có `t`, rơi về
    # hằng khi không, nên hai nguồn không lệch nhau ở giá trị mặc định. Dải lấy đúng từ bảng đo
    # 04/09 trong docstring `relight.NOI_KHOI` (0,15 → gần phẳng · 1,6 → mặt nạ thạch cao).
    light_noi_khoi: float = field(default=0.8, metadata=K(
        "Ánh sáng 3D: nổi khối chiều sâu", 0.15, 1.6, step=0.05, unit="×", group="Ánh sáng 3D",
        help="Đổi «chiều sâu chuẩn hoá 0..1» thành độ cao theo cạnh dài ảnh trước khi lấy pháp "
             "tuyến. Đo 04/09 trên demo_train_44 (đèn 20°, chênh sáng hai nửa mặt): 0,15 → 0,08 "
             "gần như không ra hướng · 0,8 → 0,19 (chọn) · 1,6 → 0,26 nhưng hốc mắt và cánh mũi "
             "đen kịt, ảnh đọc ra là MẶT NẠ THẠCH CAO. Trên 1,0 lỗi của bản đồ chiều sâu (biên "
             "tóc, gọng kính) bị khuếch đại thành khối giả.",
        label_en="3D lighting: depth relief",
        help_en="Turns normalised depth 0..1 into height along the long edge before normals are "
                "taken. Measured 04/09 on demo_train_44 (lamp at 20°, left/right face brightness "
                "gap): 0.15 → 0.08 barely directional · 0.8 → 0.19 (chosen) · 1.6 → 0.26 but eye "
                "sockets and nostrils go black and the face reads as a PLASTER MASK. Above 1.0 "
                "depth-map errors (hair edge, glasses) are amplified into false form."))
    light_mem_toi_da: float = field(default=0.05, metadata=K(
        "Ánh sáng 3D: softbox lớn nhất", 0.01, 0.15, step=0.005, unit="×cạnh", group="Ánh sáng 3D",
        help="Bán kính làm mềm bản đồ N·L khi thanh «Độ mềm của đèn» = 100, theo tỉ lệ cạnh dài "
             "lưới 518. Thanh của người dùng chạy 0..1 nhân với số này: nới là mọi nấc của thanh "
             "mềm hơn, siết là ngay cả 100 vẫn còn đèn cứng.",
        label_en="3D lighting: largest softbox",
        help_en="Softening radius of the N·L map at Light Softness 100, as a fraction of the "
                "518 grid's long edge. The user slider runs 0..1 times this: widen it and every "
                "notch gets softer, tighten it and even 100 still reads as a hard lamp."))
    light_cuong_toi_da: float = field(default=1.2, metadata=K(
        "Ánh sáng 3D: trần cường độ đèn", 0.3, 3.0, step=0.1, unit="×", group="Ánh sáng 3D",
        help="Thanh «Cường độ đèn» = 100 thêm bấy nhiêu lần độ sáng sẵn có ở chỗ N·L = 1. 1,2 "
             "giữ cả thanh trong vùng còn đọc ra là ánh sáng; cao nữa thì kẹp mềm nuốt hết và "
             "nửa trên của thanh hoá câm — đèn không sáng thêm, chỉ bệt.",
        label_en="3D lighting: lamp intensity ceiling",
        help_en="At Relight 100 the lamp adds this many times the existing brightness where "
                "N·L = 1. 1.2 keeps the whole slider inside what still reads as light; higher "
                "and the soft clip swallows it — the upper half of the slider goes mute, the "
                "lamp gets no brighter, only flatter."))
    light_nang_toi_da: float = field(default=1.9, metadata=K(
        "Ánh sáng 3D: trần nâng/san trên da", 1.2, 3.0, step=0.1, unit="×", group="Ánh sáng 3D",
        help="Hệ số nhân lớn nhất mà «Khử bóng đổ» được nâng một mảng tối, và cũng là biên hai "
             "chiều [1/x, x] mà «Làm dịu đèn có sẵn» được san. 1,9 ≈ +0,93 EV: trên nữa vùng "
             "bóng sâu bị kéo lên kèm cả nhiễu của nó, ảnh đọc ra là «kéo shadow».",
        label_en="3D lighting: skin lift/flatten ceiling",
        help_en="Largest multiplier Remove Cast Shadows may lift a dark patch by — and the "
                "two-sided bound [1/x, x] Fade Existing Light may flatten within. 1.9 ≈ +0.93 EV: "
                "above it deep shadows come up with their noise and the photo reads as "
                "\"shadows dragged\"."))
    light_mem_truong: float = field(default=0.03, metadata=K(
        "Ánh sáng 3D: bán kính trường sáng trên da", 0.01, 0.08, step=0.005, unit="×cạnh",
        group="Ánh sáng 3D",
        help="Bán kính lấy độ sáng TRƠN của da để khớp mô hình đèn (Khử bóng đổ + Làm dịu đèn), "
             "theo cạnh dài lưới 518. 3 % ≈ bề rộng một cánh mũi: nhỏ hơn thì trường bám theo "
             "kết cấu da và phép nâng thành bộ lọc mài nhoè; lớn hơn thì chính cái bóng bị làm "
             "mờ vào nền và phần dư biến mất cùng nó.",
        label_en="3D lighting: skin light-field radius",
        help_en="Radius of the SMOOTH skin luminance used to fit the lamp model (Remove Cast "
                "Shadows + Fade Existing Light), as a fraction of the 518 grid. 3 % ≈ one nostril "
                "wide: smaller and the field follows skin texture, turning the lift into a "
                "smear; larger and the shadow itself blurs into the base and the residual "
                "vanishes with it."))

    # ── Bóng đổ trên phông ────────────────────────────────────────────────────────────
    # Hai hằng cấp module của `backdrop_shadow.py` lên núm. Sổ đăng ký khai chúng từ 04/09 với
    # `source="constant:…"` và một lời hứa «ngày nối chỉ việc đổi một chữ» — đây là ngày đó.
    # Mặc định TRÙNG SỐ với `backdrop_shadow.NGUONG_VAO` / `VANH_CAM`, và `backdrop_shadow._tk`
    # đọc núm khi có file cấu hình, rơi về hằng khi không: hai nguồn không lệch ở mặc định.
    # Dải lấy thẳng từ bảng đo trong docstring của hai hằng ấy, không chọn cho tròn số.
    shadow_backdrop_nguong: float = field(default=0.10, metadata=K(
        "Bóng trên phông: ngưỡng bắt bóng", 0.04, 0.30, step=0.005, group="Bóng đổ",
        help="Độ thiếu sáng tương đối tối thiểu để một mảng phông được gọi là bóng. Đo trên bốn "
             "ảnh studio SẠCH của bench/corpus, phần dư của mặt đa thức bất đối xứng có p99 = "
             "0,050 · 0,055 · 0,065 · 0,077 — nên 0,10 nằm trên p99 của cả bốn. Hạ dưới 0,06 là "
             "mời chính gợn của mặt khớp vào mặt nạ: một tấm không có ai đổ bóng vẫn bị sửa. "
             "Nâng lên là chỉ bóng đậm mới được bắt, bóng nhạt kéo hết thanh cũng không đụng.",
        label_en="Backdrop shadow: detection threshold",
        help_en="Minimum relative darkening for a backdrop patch to count as a shadow. Measured "
                "on four CLEAN studio frames in bench/corpus, the asymmetric polynomial fit's "
                "residual has p99 = 0.050 · 0.055 · 0.065 · 0.077, so 0.10 sits above all four. "
                "Below 0.06 the fit's own ripple reads as a shadow and a photo with nobody "
                "casting one gets edited anyway. Raise it and only DEEP shadows are caught — a "
                "light shadow is left alone no matter how far the slider goes."))
    shadow_backdrop_vanh_cam: float = field(default=0.010, metadata=K(
        "Bóng trên phông: vành cấm quanh người", 0.002, 0.030, step=0.001, unit="×cạnh",
        group="Bóng đổ",
        help="Bề rộng vành CẤM quanh chủ thể, tỉ lệ cạnh dài — mặt nạ bóng không được chạm vào "
             "đây. Sai số biên của mặt nạ nền 256² là 0,4–0,8% cạnh dài, nên 1,0% là hai lần "
             "rưỡi mức đó. Hạ xuống là sửa được sát người hơn, viền tối mỏng đi, nhưng sai số "
             "mặt nạ lọt vào và phép nâng ăn lên chính cái áo sẫm của mẫu. Nâng lên là an toàn "
             "tuyệt đối, đổi lại bóng sát chân và sát vai để lại một viền tối ôm lấy người.",
        label_en="Backdrop shadow: exclusion band",
        help_en="Width of the FORBIDDEN band around the subject, as a fraction of the long edge "
                "— the shadow mask may not reach into it. The coarse 256² background mask's edge "
                "error is 0.4–0.8% of the long edge, so 1.0% is two and a half times that. Lower "
                "it and the fix reaches closer in and the dark rim thins, but the mask's own "
                "error slips through and the lift climbs onto the model's dark shirt. Raise it "
                "and it is absolutely safe, at the price of a dark rim hugging the subject."))

    # ── Cắt & xoay ────────────────────────────────────────────────────────────────────
    # Hai khoảng chừa của `autocrop.py`. Sổ đăng ký từng khai nhóm này «0 núm · tham số của từng
    # ảnh» — đúng với góc xoay và hộp cắt, SAI với hai con số này: chúng là GU BỐ CỤC của studio
    # và quyết định MỌI khung mà nút «Cắt tự động» trả về. `autocrop._chua_dinh_dau()` /
    # `_chua_cam()` đọc chúng ở cả hai chỗ dùng (`_chieu_cao_can`, `_giai_doc`).
    crop_headroom_ipd: float = field(default=0.25, metadata=K(
        "Cắt tự động: khoảng thở trên đỉnh đầu", 0.05, 0.80, step=0.01, unit="ipd",
        group="Cắt & xoay",
        help="Khoảng chừa phía TRÊN đỉnh đầu (kể cả tóc), đo bằng khoảng cách hai đồng tử. 0,25 "
             "IPD ≈ 1,6 cm trên người thật — đủ để đỉnh đầu không dính mép khung, chưa đủ nhiều "
             "để thành một mảng trống. Hạ sát 0,05 là ảnh hồ sơ ôm sát đầu; nâng lên 0,6–0,8 là "
             "kiểu tạp chí chừa nhiều trời phía trên, đổi lại khung phải cao hơn nên cắt ít đi.",
        label_en="Auto-crop: headroom above the crown",
        help_en="Space left ABOVE the crown (hair included), measured in interpupillary "
                "distances. 0.25 IPD ≈ 1.6 cm on a real person — enough that the crown does not "
                "touch the frame edge, not so much that it becomes an empty band. Down at 0.05 "
                "you get tight ID-photo framing; up at 0.6–0.8 you get the magazine look with "
                "sky above, at the price of a taller frame that crops less."))
    crop_chin_ipd: float = field(default=0.35, metadata=K(
        "Cắt tự động: khoảng chừa dưới cằm", 0.05, 1.00, step=0.01, unit="ipd",
        group="Cắt & xoay",
        help="Khoảng chừa DƯỚI cằm. Cạnh dưới liếm đúng vào cằm là lỗi nặng hơn cắt hẳn nửa "
             "người: nó trông như một tai nạn. 0,35 IPD đủ để thấy rõ đây là «cắt ở cổ/ngực», "
             "một lựa chọn có chủ ý. Nâng lên là khung lấy thêm ngực/vai; hạ quá là mời đúng cái "
             "lỗi mà con số này sinh ra để chặn.",
        label_en="Auto-crop: room below the chin",
        help_en="Space left BELOW the chin. A bottom edge licking the chin reads worse than "
                "cropping half the body — it looks like an accident. 0.35 IPD makes it clearly a "
                "deliberate \"cut at the neck/chest\". Raise it and the frame takes in more "
                "chest and shoulders; lower it too far and you invite exactly the failure this "
                "number exists to prevent."))

    # ── Tự động (nút "AI edit") ────────────────────────────────────────────────────────
    #
    # Toàn bộ phần "AI" của app sống ở `auto.py`, và nó chỉ làm hai việc: ĐO ảnh rồi CHỌN SỐ.
    # Studio chụp da châu Á dưới softbox cần ngưỡng khác hẳn studio chụp ngoài trời, nên mọi
    # ngưỡng của cả hai việc đó nằm dưới đây — KÈM BỀ RỘNG DẢI CHUYỂN TIẾP của từng ngưỡng.
    # Ngưỡng mà không có bề rộng đi cùng thì mới vặn được một nửa: hạ `auto_child_face_h` xuống
    # trong khi dải vẫn kẹt ở ±0.15 nghĩa là biên quyết định dịch nhưng độ dứt khoát thì không,
    # và độ dứt khoát mới là thứ quyết định cùng một người chụp hai kiểu có ra hai preset không.
    #
    # CÒN CHÔN TRONG `auto.py`, CỐ Ý: 18 con số của bảng `BASELINE` (9 vùng × 2 cột). Chúng là
    # kết quả ĐO trên bốn ảnh studio ở phân vị 25, không phải sở thích, và không ai chỉnh nổi
    # một ô bằng mắt — 18 thanh trượt phải kéo cùng nhau đúng là cái bảng 80 thanh mà đầu file
    # này nói là không dùng nổi. Cách hiệu chỉnh cho studio khác là nhân CẢ CỘT:
    # `auto_wrinkle_ref` cho cột mật độ ridge, `auto_occlusion_ref` cho cột che khuất.
    #
    # ĐƠN VỊ CỦA MỌI MẬT ĐỘ LÀ **TRÊN IPD² DA**, KHÔNG PHẢI TRÊN MEGAPIXEL DA. Đo được: cùng
    # một ảnh, mật độ đốm trên MP-da là 252 ở proxy 1600px nhưng 104 ở 2600px — vì số pixel da
    # tăng theo bình phương độ phân giải còn số đốm thì không. Cùng phép đo ấy tính trên IPD²
    # ra 8.4 và 9.0. Nếu không quy theo IPD² thì nút "AI edit" bấm ở preview và bấm lúc xuất
    # ảnh sẽ cho hai bộ tham số khác nhau.

    auto_gain_lo: float = field(default=0.45, metadata=K(
        "Sàn hệ số co giãn", 0.1, 1.0, step=0.05, unit="×", group="Tự động",
        help="Mọi slider tự động đều là 'giá trị preset × hệ số đo được'. Sàn này giữ cho ảnh "
             "da rất đẹp vẫn được chỉnh nhẹ thay vì tắt hẳn — người dùng bấm nút mà không thấy "
             "gì đổi sẽ tưởng nút hỏng.",
        label_en="Scaling factor floor",
        help_en="Every auto slider is 'preset value × measured factor'. This floor keeps photos "
                "with beautiful skin still getting a light edit instead of switching off — a user "
                "who presses the button and sees nothing change assumes the button is broken."))
    auto_gain_hi: float = field(default=1.65, metadata=K(
        "Trần hệ số co giãn", 1.0, 3.0, step=0.05, unit="×", group="Tự động",
        help="Trần này là thứ giữ cho ảnh da rất xấu không bị chỉnh quá tay. Nâng lên là cho "
             "phép tự động mạnh tay hơn con người thường chọn.",
        label_en="Scaling factor ceiling",
        help_en="This ceiling is what keeps photos with very bad skin from being over-edited. "
                "Raise it and you allow the automation a heavier hand than a person would usually "
                "choose."))
    auto_curve: float = field(default=0.80, metadata=K(
        "Độ cong đường co giãn", 0.3, 1.5, step=0.05, group="Tự động",
        help="Số mũ áp lên tỉ số (đo được / tham chiếu). Dưới 1.0 là NÉN: gấp đôi khuyết điểm "
             "không có nghĩa là gấp đôi mức xoá. Để 1.0 là tuyến tính.",
        label_en="Scaling curve exponent",
        help_en="Exponent applied to the (measured / reference) ratio. Below 1.0 COMPRESSES: "
                "twice the blemishes does not mean twice the removal. 1.0 is linear."))

    auto_blemish_ref: float = field(default=5.0, metadata=K(
        "Mật độ đốm tham chiếu", 1.0, 25.0, step=0.25, unit="đốm/ipd²", group="Tự động",
        help="Mật độ ứng với hệ số 1.0, tức là 'da trung bình' — ảnh đo ra đúng số này sẽ nhận "
             "nguyên giá trị của preset nền. Đo trên bốn ảnh mẫu: 4.6 / 8.4 / 4.9 / 6.1.",
        label_en="Reference blemish density",
        help_en="The density that maps to factor 1.0, i.e. 'average skin' — a photo measuring "
                "exactly this receives the base preset's values unchanged. Measured on the four "
                "sample photos: 4.6 / 8.4 / 4.9 / 6.1."))

    auto_ridge_floor: float = field(default=2.0, metadata=K(
        "Sàn độ sâu rãnh", 0.5, 8.0, step=0.1, group="Tự động",
        help="Đơn vị L*. Nông hơn ngưỡng này là nhiễu và lỗ chân lông, không phải nếp nhăn.",
        label_en="Groove depth floor",
        help_en="In L*. Shallower than this is noise and pores, not wrinkles."))
    auto_ridge_ceil: float = field(default=12.0, metadata=K(
        "Trần độ sâu rãnh", 4.0, 40.0, step=0.5, group="Tự động",
        help="Đơn vị L*. ĐÂY LÀ NÚM QUAN TRỌNG NHẤT CỦA PHÉP ĐO NẾP NHĂN. Frangi không phân "
             "biệt nổi nếp nhăn với sợi tóc rủ xuống trán — cả hai đều là 'đường tối thuôn "
             "dài'. Nhưng nếp nhăn là rãnh NÔNG (2-8 L* dưới nền da cục bộ) còn sợi tóc, hàng "
             "mi và dây chuyền là đường SÂU (15-40 L*). Đo trên bốn ảnh mẫu: bỏ trần này thì "
             "một ảnh có tóc loà xoà trước trán cho mật độ ridge trán 0.038, cao gấp 26 lần "
             "ảnh không có tóc — trong khi cả hai người đều trẻ và trán đều nhẵn.",
        label_en="Groove depth ceiling",
        help_en="In L*. THE SINGLE MOST IMPORTANT KNOB OF THE WRINKLE MEASUREMENT. Frangi cannot "
                "tell a wrinkle from a hair strand falling over the forehead — both are 'dark "
                "elongated lines'. But wrinkles are SHALLOW grooves (2-8 L* below the local skin "
                "base) while hair strands, lashes and necklaces are DEEP lines (15-40 L*). "
                "Measured on the four sample photos: without this ceiling, one photo with loose "
                "hair over the forehead gives a forehead ridge density of 0.038, 26 times that of "
                "a photo without hair — even though both subjects are young and both foreheads "
                "smooth."))
    auto_ridge_base: float = field(default=3.0, metadata=K(
        "Bán kính nền đo độ sâu", 1.0, 8.0, step=0.25, unit="×", group="Tự động",
        help="Nhân với tầng Frangi lớn nhất. Độ sâu rãnh đo so với nền da CỤC BỘ chứ không "
             "phải trung vị toàn mặt: mặt đánh sáng một bên thì nửa tối nằm dưới trung vị toàn "
             "mặt cả chục L*, và ngưỡng toàn cục sẽ vứt sạch nửa khuôn mặt đó.",
        label_en="Depth base radius",
        help_en="Multiplied by the largest Frangi scale. Groove depth is measured against the "
                "LOCAL skin base, not the whole-face median: on a face lit from one side, the "
                "dark half sits a good ten L* below the whole-face median, and a global threshold "
                "would throw that entire half away."))
    auto_wrinkle_ref: float = field(default=1.0, metadata=K(
        "Độ nhạy nếp nhăn", 0.3, 3.0, step=0.05, unit="×", group="Tự động",
        help="Nhân với BẢNG MỨC NỀN TỪNG VÙNG trong `auto.BASELINE`. Mỗi vùng có mức nền riêng "
             "vì mỗi vùng đọc ra một con số khác nhau trên cùng một khuôn mặt trẻ da nhẵn: "
             "vùng đuôi mắt 0.0111 (hàng mi và eyeliner nằm lọt trong đó), vùng khoé miệng "
             "0.0012. Một mức tham chiếu chung cho cả mười vùng đẩy `eye_wrinkles` lên kịch "
             "trần ở CẢ BỐN ảnh mẫu, dù không ai trong đó có vết chân chim. Hạ núm này xuống "
             "là bắt tự động nhạy hơn với nếp nhăn ở mọi vùng cùng lúc.",
        label_en="Wrinkle sensitivity",
        help_en="Multiplies the PER-REGION BASELINE TABLE in `auto.BASELINE`. Each region has its "
                "own baseline because each reads out a different number on the same young, smooth "
                "face: the eye-corner region 0.0111 (lashes and eyeliner fall inside it), the "
                "mouth-corner region 0.0012. One shared reference for all ten regions pushed "
                "`eye_wrinkles` to the ceiling on ALL FOUR sample photos, though none of them has "
                "crow's feet. Lowering this knob makes the automation more sensitive to wrinkles "
                "in every region at once."))
    auto_wrinkle_wake: float = field(default=0.0, metadata=K(
        "Trần đánh thức slider nếp nhăn", 0.0, 60.0, step=1.0, group="Tự động",
        help="Preset nền để phần lớn slider nếp nhăn ở 0, và nhân hệ số với 0 thì mãi là 0. "
             "Núm này cho phép tự động BẬT một slider đang tắt khi đo được vượt mức nền.\n\n"
             "MẶC ĐỊNH LÀ 0, TỨC LÀ TẮT, và đó là kết luận rút ra từ đo đạc chứ không phải sự "
             "thận trọng chung chung: trên bốn ảnh mẫu, MỌI lần cơ chế này định bật thêm một "
             "slider đều do tóc, dây chuyền hoặc eyeliner — không lần nào do nếp nhăn thật. "
             "Việc bật slider đúng ra thuộc về PRESET NHÓM CHỦ THỂ: preset `elderly_female` đã "
             "bật sẵn cả mười slider nếp nhăn, và phần đo đạc chỉ co giãn chúng. Bật núm này "
             "lên nếu studio của bạn chụp nhiều người lớn tuổi mà classifier hay đoán trượt.",
        label_en="Wrinkle slider wake threshold",
        help_en="The base presets leave most wrinkle sliders at 0, and a factor times 0 stays 0 "
                "forever. This knob lets the automation TURN ON a slider that is off when the "
                "measurement exceeds the baseline.\n\n"
                "THE DEFAULT IS 0, MEANING OFF, and that is a conclusion drawn from measurement, "
                "not generic caution: on the four sample photos, EVERY time this mechanism tried "
                "to switch on an extra slider it was because of hair, a necklace or eyeliner — "
                "not once because of a real wrinkle. Turning sliders on properly belongs to the "
                "SUBJECT-GROUP PRESET: the `elderly_female` preset already enables all ten "
                "wrinkle sliders, and the measurement merely scales them. Turn this up if your "
                "studio shoots many elderly subjects and the classifier keeps guessing wrong."))

    auto_unify_ref: float = field(default=4.3, metadata=K(
        "Độ lệch chuẩn sắc độ tham chiếu", 1.0, 12.0, step=0.1, group="Tự động",
        help="Chuẩn Euclid của độ lệch chuẩn a* và b* trong vùng da. Da loang lổ cho số cao. "
             "Đo trên bốn ảnh mẫu: 3.95 - 4.56.",
        label_en="Reference chroma std dev",
        help_en="Euclidean norm of the a* and b* standard deviations over the skin region. "
                "Blotchy skin scores high. Measured on the four sample photos: 3.95 - 4.56."))
    auto_shine_ref: float = field(default=0.045, metadata=K(
        "Tỉ lệ bóng dầu tham chiếu", 0.005, 0.30, step=0.005, group="Tự động",
        help="Trung bình bản đồ bóng dầu trên vùng da. Đo trên bốn ảnh mẫu: 0.040 - 0.062.",
        label_en="Reference shine fraction",
        help_en="Mean of the shine map over the skin region. Measured on the four sample photos: "
                "0.040 - 0.062."))
    auto_dark_ref: float = field(default=5.5, metadata=K(
        "Chênh lệch quầng thâm tham chiếu", 1.0, 20.0, step=0.25, group="Tự động",
        help="Đơn vị L*: gò má sáng hơn vùng dưới mắt bao nhiêu. Đo trên bốn ảnh mẫu: "
             "4.5 - 6.7.",
        label_en="Reference dark-circle contrast",
        help_en="In L*: how much brighter the cheekbone is than the under-eye. Measured on the "
                "four sample photos: 4.5 - 6.7."))

    auto_occlusion_max: float = field(default=0.010, metadata=K(
        "Ngưỡng che khuất VƯỢT MỨC NỀN", 0.0, 0.20, step=0.002, group="Tự động",
        help="Tỉ lệ diện tích một vùng bị cấu trúc tối SÂU phủ lên — tóc, hàng mi, bàn tay, "
             "dây chuyền — TRỪ ĐI mức nền của chính vùng đó trong `auto.BASELINE`. Vượt ngưỡng "
             "thì số đo của vùng đó KHÔNG ĐƯỢC DÙNG, slider giữ nguyên giá trị preset và "
             "evidence ghi rõ lý do.\n\n"
             "Phải trừ mức nền chứ không so tuyệt đối: vùng đuôi mắt LÚC NÀO cũng có hàng mi "
             "nằm trong (nền 0.017) còn vùng gò má thì gần như không bao giờ có gì (nền "
             "0.001). Một ngưỡng tuyệt đối đủ rộng để tha cho hàng mi thì cũng đủ rộng để cho "
             "lọt một nắm tóc trên trán. Thà trả về giá trị preset còn hơn trả về một con số "
             "đo từ nắm tóc đó.",
        label_en="Occlusion threshold ABOVE BASELINE",
        help_en="The fraction of a region's area covered by DEEP dark structure — hair, lashes, a "
                "hand, a necklace — MINUS that region's own baseline in `auto.BASELINE`. Past the "
                "threshold, that region's measurement is NOT USED: the slider keeps its preset "
                "value and the evidence states why.\n\n"
                "It must subtract the baseline rather than compare absolutes: the eye-corner "
                "region ALWAYS has lashes inside it (baseline 0.017) while the cheek region "
                "almost never holds anything (baseline 0.001). An absolute threshold loose enough "
                "to forgive lashes is also loose enough to let a handful of forehead hair "
                "through. Better to return the preset value than a number measured off that "
                "handful of hair."))

    auto_child_face_h: float = field(default=2.45, metadata=K(
        "Ngưỡng chiều cao mặt của trẻ em", 2.0, 3.2, step=0.05, unit="ipd", group="Tự động",
        help="Chiều cao viền mặt tính theo IPD. Trẻ em NHỎ HƠN ngưỡng này: khoảng cách hai "
             "đồng tử gần đạt mức người lớn từ rất sớm trong khi khuôn mặt còn dài ra nhiều "
             "năm nữa, nên mặt trẻ em 'ngắn' hơn khi đo bằng IPD. Đo trên bốn người lớn mẫu: "
             "2.60 - 2.88.",
        label_en="Child face-height threshold",
        help_en="Face-outline height in IPD units. Children fall BELOW this threshold: the pupil "
                "distance nears adult size very early while the face keeps lengthening for years, "
                "so a child's face is 'shorter' when measured in IPD. Measured on the four adult "
                "samples: 2.60 - 2.88."))
    auto_child_forehead: float = field(default=0.255, metadata=K(
        "Ngưỡng tỉ lệ trán của trẻ em", 0.15, 0.40, step=0.005, group="Tự động",
        help="Phần chiều cao mặt nằm trên chân mày. Trẻ em CAO HƠN ngưỡng này — hộp sọ phát "
             "triển trước phần mặt. Đo trên bốn người lớn mẫu: 0.214 - 0.237.",
        label_en="Child forehead-ratio threshold",
        help_en="The share of face height above the brows. Children fall ABOVE this threshold — "
                "the skull develops before the face does. Measured on the four adult samples: "
                "0.214 - 0.237."))
    auto_child_eye: float = field(default=0.205, metadata=K(
        "Ngưỡng tỉ lệ mắt của trẻ em", 0.15, 0.30, step=0.005, group="Tự động",
        help="Bề rộng khe mi chia bề rộng mặt. Trẻ em CAO HƠN ngưỡng này: mắt gần như đạt cỡ "
             "người lớn từ sớm. Đo trên bốn người lớn mẫu: 0.185 - 0.196.",
        label_en="Child eye-ratio threshold",
        help_en="Eye-aperture width divided by face width. Children fall ABOVE this threshold: "
                "eyes reach near-adult size early. Measured on the four adult samples: 0.185 - "
                "0.196."))
    auto_elderly_ridge: float = field(default=3.0, metadata=K(
        "Ngưỡng nếp nhăn của người lớn tuổi", 1.5, 10.0, step=0.1, unit="×", group="Tự động",
        help="Mật độ ridge ở nửa dưới khuôn mặt, tính bằng BỘI SỐ mức nền của da trẻ. CHỈ tính "
             "nửa dưới: trán và vùng giữa hai chân mày là nơi tóc hay rủ xuống, còn vùng đuôi "
             "mắt thì lẫn hàng mi và eyeliner. Đo trên bốn người trẻ mẫu: 0.93× - 1.59×, nên "
             "ngưỡng 3.0 cách đám đó gần gấp đôi.\n\n"
             "Tính theo bội số chứ không theo mật độ tuyệt đối để ngưỡng này còn ý nghĩa sau "
             "khi ai đó chỉnh `auto_wrinkle_ref` hoặc hiệu chỉnh lại bảng nền cho studio khác.",
        label_en="Elderly wrinkle threshold",
        help_en="Ridge density over the lower half of the face, as a MULTIPLE of the young-skin "
                "baseline. Lower half ONLY: the forehead and the area between the brows are where "
                "hair tends to fall, and the eye-corner region mixes in lashes and eyeliner. "
                "Measured on the four young samples: 0.93× - 1.59×, so the 3.0 threshold sits "
                "nearly twice as far out.\n\n"
                "A multiple rather than an absolute density, so this threshold keeps its meaning "
                "after someone adjusts `auto_wrinkle_ref` or recalibrates the baseline table for "
                "another studio."))
    auto_beard_dark: float = field(default=8.0, metadata=K(
        "Ngưỡng sạm của vùng râu", 2.0, 25.0, step=0.5, group="Tự động",
        help="Đơn vị L*: gò má sáng hơn vùng ria-cằm bao nhiêu, đo ở PHÂN VỊ 75 chứ không phải "
             "trung vị. Râu làm sạm TOÀN BỘ vùng nên phân vị cao cũng tụt; còn bóng đổ hay bàn "
             "tay che chỉ làm sạm một phần nên phân vị cao vẫn giữ nguyên. Đo trên bốn ảnh mẫu "
             "(đều là nữ): trung vị cho 4.2-11.6 và suýt báo nhầm, phân vị 75 cho 0.4-6.8.",
        label_en="Beard-zone darkening threshold",
        help_en="In L*: how much brighter the cheekbone is than the mustache-chin zone, measured "
                "at the 75TH PERCENTILE, not the median. A beard darkens the WHOLE zone, so even "
                "the high percentile drops; a cast shadow or covering hand darkens only part of "
                "it, so the high percentile holds. Measured on the four samples (all female): the "
                "median gave 4.2-11.6 and nearly false-alarmed, the 75th percentile gave 0.4-6.8."))
    auto_beard_texture: float = field(default=1.35, metadata=K(
        "Ngưỡng kết cấu vùng râu", 1.0, 3.0, step=0.05, unit="×", group="Tự động",
        help="Năng lượng tần số cao của vùng ria-cằm chia cho của gò má. Râu vừa SẠM vừa RÁP; "
             "phải có CẢ HAI mới tính, vì bóng đổ dưới cằm thì sạm mà nhẵn, còn viền môi và "
             "răng hở thì ráp mà không sạm.",
        label_en="Beard-zone texture threshold",
        help_en="High-frequency energy of the mustache-chin zone divided by the cheek's. A beard "
                "is both DARK and ROUGH; BOTH are required, because a shadow under the chin is "
                "dark but smooth, while lip edges and visible teeth are rough but not dark."))
    auto_brow_thick: float = field(default=0.155, metadata=K(
        "Ngưỡng bề dày chân mày", 0.08, 0.30, step=0.005, unit="ipd", group="Tự động",
        help="Manh mối phụ cho giới tính, trọng số `auto_brow_weight` thấp vì kẻ chân mày làm "
             "sai lệch.\n\n"
             "ĐO LẠI 01/08 TRÊN BỐN ẢNH MẪU: 0.208 - 0.227 ipd ở CẢ 1200px lẫn 2400px (số cũ "
             "ghi ở đây là 0.127-0.134, đo trước khi vùng `brow_l/brow_r` khép thành đa giác "
             "kín gồm cả mép trên lẫn mép dưới mày). Nghĩa là cả bốn ảnh — đều là nữ — đang nằm "
             "TRÊN ngưỡng 0.155 và góp trọn 1.0 cho điểm nam. Manh mối này hiện BÃO HOÀ, không "
             "còn phân biệt được ai; ngưỡng đúng cho bảng đo mới nằm quanh 0.24-0.25. Chưa đổi "
             "mặc định vì đổi ngưỡng là đổi nhóm chủ thể của mọi ảnh đã lưu preset.",
        label_en="Brow thickness threshold",
        help_en="A secondary gender cue, carrying the low `auto_brow_weight` because drawn-on "
                "brows skew the measurement.\n\n"
                "RE-MEASURED 01/08 ON THE FOUR SAMPLES: 0.208 - 0.227 ipd at both 1200px and "
                "2400px (the old figure recorded here, 0.127-0.134, predates `brow_l/brow_r` "
                "closing into a polygon that includes both the upper and lower brow edge). That "
                "means all four samples — all female — sit ABOVE the 0.155 threshold and "
                "contribute a full 1.0 to the male score. The cue is currently SATURATED and no "
                "longer distinguishes anyone; the right threshold for the new measurements is "
                "around 0.24-0.25. The default is left alone because moving the threshold "
                "changes the subject group of every photo with a saved preset."))
    auto_male_needs: float = field(default=0.55, metadata=K(
        "Điểm tối thiểu để kết luận nam", 0.3, 1.0, step=0.05, group="Tự động",
        help="Đoán nhầm nữ thành nam là giữ lại texture đáng lẽ nên làm mịn — sai lệch nhẹ. "
             "Đoán nhầm nam thành nữ rồi làm mịn mạnh thì ra mặt nhựa — sai lệch nặng. Nhưng "
             "trên ảnh chân dung studio, manh mối hình học gần như bị TƯ THẾ CHỤP nuốt hết "
             "(đo được: khoảng cách mày-mắt biến thiên 0.16-0.27 giữa BỐN người cùng giới), "
             "nên ngưỡng đặt cao và râu là bằng chứng gần như bắt buộc.",
        label_en="Minimum score to conclude male",
        help_en="Mistaking a woman for a man keeps texture that should have been smoothed — a "
                "mild error. Mistaking a man for a woman and smoothing hard produces a plastic "
                "face — a severe one. But in studio portraits the geometric cues get almost "
                "entirely SWALLOWED BY POSE (measured: brow-to-eye distance varies 0.16-0.27 "
                "across FOUR same-gender subjects), so the threshold sits high and a beard is "
                "close to mandatory evidence."))

    # ── Tự động: BỀ RỘNG DẢI CHUYỂN TIẾP của từng ngưỡng phân nhóm ─────────────────────
    #
    # Bảy ngưỡng manh mối ở trên, mỗi cái một núm bề rộng ở đây. Không manh mối nào là ngưỡng
    # CỨNG: mọi số đo trong `auto.py` có sai số vài phần trăm, và một quyết định lật hẳn khi số
    # đo nhích 0.001 nghĩa là cùng một người, chụp hai kiểu, nhận hai preset khác nhau. Bề rộng
    # tính là TỔNG hai bên — 0.30 nghĩa là ±0.15 quanh ngưỡng.
    #
    # `auto_male_needs` và `auto_occlusion_max` CỐ Ý không có núm bề rộng: chúng không so trên
    # số đo thô mà so trên điểm ĐÃ tổng hợp từ các manh mối mềm ở trên, nên làm mềm thêm một
    # lần nữa là làm mờ đúng chỗ cuối cùng còn cần dứt khoát — và làm mờ hai lần thì không ai
    # còn đọc ra được vì sao máy chọn nhóm đó.
    #
    # Siết tất cả về gần 0 là biến phần phân nhóm thành một cỗ máy lật trạng thái; nới tất cả
    # ra rất rộng là biến mọi manh mối thành 0.5 và mọi khuôn mặt thành cùng một nhóm.
    auto_child_face_h_band: float = field(default=0.30, metadata=K(
        "Dải chuyển tiếp — chiều cao mặt", 0.05, 1.0, step=0.01, unit="ipd", group="Tự động",
        help="Quanh `auto_child_face_h`. Ở mặc định 2.45 ± 0.15 thì vùng lưỡng lự là 2.30-2.60, "
             "còn bốn người lớn mẫu đo được 2.60-2.88 — tức mép trên của dải chạm đúng người "
             "thấp nhất trong nhóm. Nới rộng thêm là bắt đầu cho người lớn mặt ngắn một phần "
             "điểm trẻ em, và preset trẻ em gần như không làm gì cả.",
        label_en="Transition band — face height",
        help_en="Around `auto_child_face_h`. At the default 2.45 ± 0.15 the undecided zone is "
                "2.30-2.60, while the four adult samples measured 2.60-2.88 — the band's upper "
                "edge touches exactly the shortest-faced person in the group. Widen it further "
                "and short-faced adults start earning part of the child score, and the child "
                "preset does almost nothing at all."))
    auto_child_forehead_band: float = field(default=0.050, metadata=K(
        "Dải chuyển tiếp — tỉ lệ trán", 0.005, 0.20, step=0.005, group="Tự động",
        help="Quanh `auto_child_forehead`. Ở mặc định 0.255 ± 0.025 thì vùng lưỡng lự là "
             "0.230-0.280 còn bốn người lớn mẫu đo 0.214-0.237, nên một người trong số đó đã "
             "nằm trong dải. Đây là manh mối dễ bị tóc mái và đường chân tóc làm lệch nhất "
             "trong ba manh mối trẻ em.",
        label_en="Transition band — forehead ratio",
        help_en="Around `auto_child_forehead`. At the default 0.255 ± 0.025 the undecided zone is "
                "0.230-0.280, while the four adult samples measured 0.214-0.237 — so one of them "
                "already sits inside the band. Of the three child cues this is the one most "
                "easily skewed by bangs and the hairline."))
    auto_child_eye_band: float = field(default=0.030, metadata=K(
        "Dải chuyển tiếp — tỉ lệ mắt", 0.005, 0.15, step=0.005, group="Tự động",
        help="Quanh `auto_child_eye`. Ở mặc định 0.205 ± 0.015 thì vùng lưỡng lự là 0.190-0.220 "
             "và chồng lên mép trên của bốn người lớn mẫu (0.185-0.196). Hẹp nhất trong ba dải "
             "vì đây cũng là tỉ lệ chật nhất: cả nhóm trẻ em lẫn nhóm người lớn nằm trong một "
             "khoảng rất mỏng, nên dải rộng sẽ nuốt luôn cả hai.",
        label_en="Transition band — eye ratio",
        help_en="Around `auto_child_eye`. At the default 0.205 ± 0.015 the undecided zone is "
                "0.190-0.220 and overlaps the upper edge of the four adult samples (0.185-0.196). "
                "Narrowest of the three bands because this is also the tightest ratio: the child "
                "group and the adult group both live in a very thin range, so a wide band would "
                "swallow them both."))
    auto_elderly_ridge_band: float = field(default=0.80, metadata=K(
        "Dải chuyển tiếp — nếp nhăn tuổi", 0.1, 2.0, step=0.05, unit="×", group="Tự động",
        help="Nhân với CHÍNH `auto_elderly_ridge` chứ không phải một con số tuyệt đối, để dải "
             "co giãn theo ngưỡng khi ai đó chỉnh ngưỡng hoặc hiệu chỉnh lại bảng nền cho "
             "studio khác. Ở mặc định 3.0× và 0.80 thì vùng lưỡng lự là 1.8×-4.2× mức nền, còn "
             "bốn người trẻ mẫu đo 0.93×-1.59×, tức người cao nhất còn cách mép dưới 0.21×. "
             "Nới quá 1.0 là mép dưới tụt vào giữa đám đó và người trẻ bắt đầu ăn điểm tuổi.",
        label_en="Transition band — age wrinkles",
        help_en="Multiplied by `auto_elderly_ridge` ITSELF rather than an absolute number, so the "
                "band stretches with the threshold when someone adjusts it or recalibrates the "
                "baseline table for another studio. At the defaults 3.0× and 0.80 the undecided "
                "zone is 1.8×-4.2× of baseline, while the four young samples measured 0.93×-1.59× "
                "— the highest is still 0.21× clear of the lower edge. Widen past 1.0 and the "
                "lower edge sinks into that pack, and young faces start earning age score."))
    auto_beard_dark_band: float = field(default=4.0, metadata=K(
        "Dải chuyển tiếp — sạm vùng râu", 0.5, 15.0, step=0.5, unit="L*", group="Tự động",
        help="Quanh `auto_beard_dark`. Ở mặc định 8.0 ± 2.0 thì vùng lưỡng lự là 6.0-10.0 L*, "
             "còn bốn ảnh mẫu (đều là nữ, không ai có râu) đo phân vị 75 ra 0.4-6.8 — ảnh cao "
             "nhất đã lọt vào trong dải và ăn một phần điểm râu. Nới thêm là cho mọi phụ nữ có "
             "bóng đổ dưới cằm một phần điểm nam. Nhưng nhớ hướng của rủi ro: đoán nhầm nữ "
             "thành nam chỉ là giữ lại texture đáng lẽ nên làm mịn, nhẹ hơn hẳn chiều ngược "
             "lại là làm mịn mạnh một khuôn mặt nam và ra mặt nhựa.",
        label_en="Transition band — beard darkening",
        help_en="Around `auto_beard_dark`. At the default 8.0 ± 2.0 the undecided zone is "
                "6.0-10.0 L*, while the four samples (all female, none bearded) measured 0.4-6.8 "
                "at the 75th percentile — the highest already falls inside the band and earns "
                "partial beard score. Widen further and every woman with a shadow under her chin "
                "earns part of the male score. But remember which way the risk points: mistaking "
                "a woman for a man merely keeps texture that should have been smoothed, far "
                "milder than the reverse — smoothing a male face hard into plastic."))
    auto_beard_texture_band: float = field(default=0.30, metadata=K(
        "Dải chuyển tiếp — ráp vùng râu", 0.05, 1.0, step=0.05, unit="×", group="Tự động",
        help="Quanh `auto_beard_texture`. Hai manh mối râu lấy MIN chứ không phải trung bình, "
             "nên nới riêng dải này không tự nó kết luận được nam. Nhưng siết cả hai dải cùng "
             "lúc thì điểm râu nhảy 0→1 chỉ vì ảnh nét hơn một chút hoặc lấy nét lệch ra sau.",
        label_en="Transition band — beard roughness",
        help_en="Around `auto_beard_texture`. The two beard cues take the MIN, not the mean, so "
                "loosening this band alone cannot conclude male by itself. But tighten both bands "
                "at once and the beard score jumps 0→1 just because a photo is slightly sharper "
                "or focus landed slightly behind."))
    auto_brow_thick_band: float = field(default=0.030, metadata=K(
        "Dải chuyển tiếp — bề dày chân mày", 0.005, 0.15, step=0.005, unit="ipd",
        group="Tự động",
        help="Quanh `auto_brow_thick`. Dải rộng ở đây chấp nhận được vì manh mối này chỉ có "
             "trọng số `auto_brow_weight`. Ở mặc định 0.155 ± 0.015 (dải 0.140-0.170), cả bốn "
             "ảnh mẫu đo lại 01/08 được 0.208-0.227 nên nằm TRÊN dải và góp trọn 1.0 — không "
             "phải 0 như bản ghi cũ nói. Phải nới dải quá 0.11 thì mép trên mới vượt được ảnh "
             "thấp nhất (0.208) và điểm chân mày mới bắt đầu hạ.",
        label_en="Transition band — brow thickness",
        help_en="Around `auto_brow_thick`. A wide band is acceptable here because this cue only "
                "carries `auto_brow_weight`. At the default 0.155 ± 0.015 (band 0.140-0.170) "
                "all four samples, re-measured 01/08 at 0.208-0.227, sit ABOVE the band and "
                "contribute a full 1.0 — not the 0 the old note claimed. The band has to widen "
                "past 0.11 before its upper edge clears the lowest sample (0.208) and the brow "
                "score starts coming down."))
    auto_brow_weight: float = field(default=0.25, metadata=K(
        "Trọng số chân mày trong điểm nam", 0.0, 0.5, step=0.05, group="Tự động",
        help="Điểm nam = râu × (1 − núm này) + chân mày × núm này. Chân mày chỉ được 0.25 vì "
             "KẺ CHÂN MÀY làm sai lệch hẳn phép đo, còn râu thì không giả được và không phụ "
             "thuộc góc chụp. Trần 0.5 là có lý do: `auto_male_needs` mặc định 0.55, nên ở mọi "
             "giá trị trong khoảng này chân mày một mình KHÔNG BAO GIỜ kết luận được nam — râu "
             "vẫn là bằng chứng bắt buộc. Để 0 là bỏ hẳn manh mối chân mày.",
        label_en="Brow weight in male score",
        help_en="Male score = beard × (1 − this knob) + brows × this knob. Brows get only 0.25 "
                "because DRAWN-ON BROWS skew the measurement outright, while a beard cannot be "
                "faked and does not depend on shooting angle. The 0.5 ceiling has a reason: "
                "`auto_male_needs` defaults to 0.55, so at every value in this range brows alone "
                "can NEVER conclude male — a beard stays mandatory evidence. 0 drops the brow cue "
                "entirely."))

    # ── Tự động: che khuất và cửa sổ độ sâu ────────────────────────────────────────────
    auto_occlusion_ref: float = field(default=1.0, metadata=K(
        "Độ nhạy che khuất", 0.3, 3.0, step=0.05, unit="×", group="Tự động",
        help="Nhân với CỘT MỨC NỀN CHE KHUẤT của `auto.BASELINE` — cột thứ hai, đúng vai trò mà "
             "`auto_wrinkle_ref` giữ cho cột thứ nhất. Mỗi vùng có mức che nền riêng: vùng đuôi "
             "mắt LÚC NÀO cũng có hàng mi nằm trong (nền 0.0167) còn gò má thì gần như không "
             "bao giờ có gì (0.0012).\n\n"
             "HẠ núm này xuống là coi mức nền thấp đi, tức phần vượt mức nền lớn lên và vùng DỄ "
             "bị kết luận 'đang bị che' — slider của vùng đó giữ nguyên giá trị preset. Đẩy lên "
             "là tha thứ nhiều hơn cho tóc, hàng mi và dây chuyền, và trả về một con số đo từ "
             "chính nắm tóc đó. Đi cùng `auto_occlusion_max`, vốn là ngưỡng áp lên phần VƯỢT "
             "mức nền này.",
        label_en="Occlusion sensitivity",
        help_en="Multiplies the OCCLUSION BASELINE COLUMN of `auto.BASELINE` — the second column, "
                "in exactly the role `auto_wrinkle_ref` plays for the first. Each region has its "
                "own occlusion baseline: the eye-corner region ALWAYS has lashes inside it "
                "(baseline 0.0167) while the cheek almost never holds anything (0.0012).\n\n"
                "LOWERING this knob treats the baseline as smaller, so the excess above it grows "
                "and regions are MORE easily concluded 'occluded' — their sliders keep the preset "
                "values. Raising it forgives hair, lashes and necklaces more, and returns a "
                "number measured off that very handful of hair. Works with `auto_occlusion_max`, "
                "which is the threshold applied to the excess ABOVE this baseline."))
    auto_ridge_band_soft: float = field(default=0.25, metadata=K(
        "Mép mềm dưới của cửa sổ độ sâu", 0.0, 1.0, step=0.05, unit="×", group="Tự động",
        help="Nhân với `auto_ridge_floor`: cửa sổ độ sâu bắt đầu mở từ mốc này và mở hết ở đúng "
             "sàn. Để 1.0 là ngưỡng cứng — rãnh sâu 1.99 L* đếm 0 còn rãnh 2.01 L* đếm đủ, và "
             "mật độ đo được của cùng một khuôn mặt nhảy giữa hai lần chụp. Để 0 là mở tuyến "
             "tính ngay từ mặt phẳng da, tức nhiễu và lỗ chân lông bắt đầu góp vào mật độ nếp "
             "nhăn — đúng thứ mà sàn độ sâu dựng lên để loại.",
        label_en="Depth window: soft lower edge",
        help_en="Multiplied by `auto_ridge_floor`: the depth window starts opening at this mark "
                "and is fully open exactly at the floor. At 1.0 it is a hard threshold — a 1.99 "
                "L* groove counts 0 while a 2.01 L* groove counts in full, and the measured "
                "density of the same face jumps between two shots. At 0 it opens linearly right "
                "from the skin plane, meaning noise and pores start contributing to wrinkle "
                "density — exactly what the depth floor was built to exclude."))
    auto_ridge_occl_soft: float = field(default=1.6, metadata=K(
        "Mép mềm trên của cửa sổ độ sâu", 1.05, 3.0, step=0.05, unit="×", group="Tự động",
        help="Nhân với `auto_ridge_ceil`: trên trần thì cửa sổ đóng dần và đóng hẳn ở mốc này. "
             "CÙNG đường dốc đó chính là bản đồ che khuất, và dùng chung là có chủ ý — phần bị "
             "loại khỏi 'nếp nhăn' đúng bằng phần được tính là 'tóc, hàng mi, dây chuyền', nên "
             "không có dải độ sâu nào rơi vào khoảng trống giữa hai bản đồ. Sát 1.0 là biên "
             "cứng, một sợi tóc mảnh có thể lọt hẳn sang phía nếp nhăn; rộng quá thì rãnh nếp "
             "nhăn sâu của người lớn tuổi bị tính một phần là che khuất và bị vứt.",
        label_en="Depth window: soft upper edge",
        help_en="Multiplied by `auto_ridge_ceil`: above the ceiling the window closes gradually "
                "and shuts completely at this mark. That SAME ramp is the occlusion map, and "
                "sharing it is deliberate — what is excluded from 'wrinkles' is exactly what is "
                "counted as 'hair, lashes, necklace', so no depth range falls into a gap between "
                "the two maps. Near 1.0 the edge is hard and a fine hair strand can slip wholly "
                "onto the wrinkle side; too wide and the deep wrinkle grooves of elderly faces "
                "get partially counted as occlusion and thrown away."))

    # ── Phông nền ─────────────────────────────────────────────────────────────────────
    # Năm núm dưới tầng của thanh Background Blur. Chúng KHÔNG đổi trần bán kính (`blur = 100`
    # vẫn là đúng bán kính cũ) — chúng đổi CÁCH thanh trượt đi tới trần đó, cách biên tóc được
    # gỡ ra khỏi nền, và lượng hạt trả về vùng đã mờ.
    bg_blur_curve_floor: float = field(default=0.60, metadata=K(
        "Độ dốc đầu thanh mờ phông", 0.1, 1.0, step=0.05, group="Phông nền",
        help="Phần TUYẾN TÍNH của đường cong thanh Background Blur. 1.0 là thang thẳng như bản "
             "cũ. Hạ xuống là dồn độ phân giải về nửa dưới thanh (mờ nhẹ có nhiều nấc để chọn "
             "hơn) — nhưng hạ quá thì mấy nấc đầu tiên không đổi nổi một pixel nào, vì bán kính "
             "của chúng tụt xuống dưới nửa pixel. Đo trên demo_train_7 @1600px: 0.60 để lại "
             "ĐÚNG MỘT nấc chết (nấc 2), 0.40 để lại ba, 0.28 để lại bốn.",
        label_en="Background blur: low-end slope",
        help_en="The LINEAR part of the Background Blur response curve. 1.0 is the old straight "
                "ramp. Lowering it packs more resolution into the bottom half of the slider "
                "(finer control over gentle blur) — but lower it too far and the first few steps "
                "stop changing any pixel, because their radius drops below half a pixel. "
                "Measured on demo_train_7 @1600px: 0.60 leaves EXACTLY ONE dead step (step 2), "
                "0.40 leaves three, 0.28 leaves four."))
    bg_blur_curve_power: float = field(default=4.0, metadata=K(
        "Độ cong thanh mờ phông", 1.0, 6.0, step=0.5, group="Phông nền",
        help="Số mũ của phần PHI TUYẾN. 1.0 là thẳng. Càng cao thì nửa dưới thanh càng nhẹ và "
             "nửa trên càng dốc. Ở 4.0 với độ dốc đầu 0.60, giữa thanh cho 32.5% bán kính tối "
             "đa thay vì 50%.",
        label_en="Background blur: curve power",
        help_en="Exponent of the NON-LINEAR part. 1.0 is straight. Higher makes the lower half "
                "gentler and the upper half steeper. At 4.0 with a 0.60 low-end slope, the "
                "midpoint delivers 32.5% of maximum radius instead of 50%."))
    bg_unmix_eps: float = field(default=0.15, metadata=K(
        "Chính quy hoá gỡ trộn biên tóc", 0.05, 0.50, step=0.01, group="Phông nền",
        help="Tỉ lệ diện tích chủ thể tối thiểu trong một cửa sổ để còn tin được phép tách 'màu "
             "tóc' khỏi 'màu nền'. Dưới mức đó phép sửa bị dập dần thay vì nổ. Đo độ đậm sợi tóc "
             "giữ được so với mức đáng có: 0.05 → 101–107% (viền tóc ĐẬM QUÁ, thành một quầng "
             "tối), 0.15 → 97–99%, 0.40 → 85–86% (bằng bản chưa hiệu chuẩn).",
        label_en="Hair-edge unmix regularisation",
        help_en="Minimum subject area fraction inside a window for the 'hair colour vs backdrop "
                "colour' split to still be trustworthy. Below that the correction is damped "
                "rather than blown up. Measured as hair-strand density retained against the "
                "correct value: 0.05 → 101–107% (hair edge too DARK, a dark halo), 0.15 → "
                "97–99%, 0.40 → 85–86% (same as the uncalibrated build)."))
    bg_depth_levels: int = field(default=4, metadata=K(
        "Số lớp độ sâu", 2, 8, step=1, group="Phông nền",
        help="Bao nhiêu bán kính mờ dựng sẵn để bản đồ độ sâu nội suy giữa chúng. Chi phí tăng "
             "gần tuyến tính theo số lớp; 4 lớp tốn 1.55 lần một lượt mờ đơn. Hạ về 2 là chỉ còn "
             "'nét / mờ hết' và một bức tường nghiêng sẽ hiện vành; nâng lên 8 gần như không "
             "thấy khác vì bản đồ độ sâu vốn đã trơn.",
        label_en="Depth-of-field levels",
        help_en="How many pre-built blur radii the depth map interpolates between. Cost grows "
                "nearly linearly with the count; 4 levels costs 1.55× a single blur pass. Drop "
                "to 2 and you only get 'sharp / fully blurred', so a slanted wall shows banding; "
                "raise to 8 and there is almost no visible difference, because the depth map is "
                "smooth to begin with."))
    bg_grain_max: float = field(default=6.0, metadata=K(
        "Trần hạt trả về nền", 0.0, 20.0, step=0.5, unit="/255", group="Phông nền",
        help="Biên độ hạt ở núm Background Grain = 100, tính bằng bậc 8-bit. Mốc: Portra 400 "
             "quét 4000 dpi cho ~4/255 ở trung gian, máy số ISO 800–1600 cho 2–5/255. Đặt 0 là "
             "tắt hẳn đường trả hạt — nền sẽ mịn như nhựa cạnh vùng da còn nguyên hạt, tức dấu "
             "hiệu ghép ảnh rõ nhất.",
        label_en="Background grain ceiling",
        help_en="Grain amplitude at Background Grain = 100, in 8-bit steps. Reference: Portra "
                "400 scanned at 4000 dpi gives ~4/255 in the midtones, a digital camera at ISO "
                "800–1600 gives 2–5/255. Set to 0 to disable grain restoration entirely — the "
                "backdrop then goes plastic-smooth next to still-grainy skin, which is the most "
                "blatant composite giveaway there is."))

    # ── Hiệu năng: nhả model AI khi rảnh (HM-AI-13) ───────────────────────────────
    # Cùng lệ `gpu_mau_xem_truoc`: KHÔNG đổi thuật toán, nó đổi lúc nào model rời RAM — và đứng
    # ở đây vì Trung tâm cấu hình dựng hàng từ `schema()`, con đường duy nhất tới màn hình. Ai
    # đọc: `server/service.py` lúc boot và ngay sau `PUT /tuning`, qua `nha_model.dat_han`.
    # Số trong câu trợ giúp: đo 24/09, `retouch/nha_model.py` đầu file (điều kiện đo ở đó).
    nha_model_ranh_phut: float = field(default=0.0, metadata=K(
        "Nhả model AI khi rảnh sau (phút, 0 = tắt)", 0.0, 120.0, step=1.0, unit="phút",
        group="Hiệu năng",
        help="Model AI nào không được dùng quá số phút này thì engine thả nó khỏi RAM; lượt kế "
             "tiếp tự nạp lại và ra ảnh TRÙNG TỪNG BIT. Đo 24/09 (máy M5 Max, ảnh 800×600): sau "
             "một buổi dùng LaMa + BiRefNet engine giữ ~11,7 GB, nhả xong còn ~0,2 GB. Cái giá: "
             "lượt đầu sau khi nhả chậm hơn — LaMa ~2,3 → ~4,0 s, BiRefNet ~4,4 → ~5,7 s. Model "
             "đang chạy không bao giờ bị nhả; tab Phông nền đang mở thì BiRefNet được giữ. Máy "
             "nhiều RAM để 0 (tắt, như trước); máy 16 GB hoặc khi MiniMax cần RAM thì đặt 5–15.",
        label_en="Release idle AI models after (minutes, 0 = off)",
        help_en="Any AI model unused for this many minutes is dropped from RAM; the next run "
                "reloads it and produces a BIT-IDENTICAL image. Measured 24/09 (M5 Max, 800×600 "
                "frame): after a session with LaMa + BiRefNet the engine holds ~11.7 GB, ~0.2 GB "
                "once released. The price: the first run after a release is slower — LaMa ~2.3 → "
                "~4.0 s, BiRefNet ~4.4 → ~5.7 s. A model that is running is never released; while "
                "the Background tab is open BiRefNet is kept. Plenty of RAM: leave 0 (off, as "
                "before); a 16 GB machine, or when MiniMax needs the RAM: 5–15."))

    # ------------------------------------------------------------------ Control Center

    @classmethod
    def schema(cls) -> list[dict[str, Any]]:
        """
        Mô tả mọi núm dưới dạng JSON để Control Center render.

        Trả về danh sách đã gom nhóm, giữ nguyên thứ tự khai báo — thứ tự đó là thứ tự
        pipeline chạy, nên bảng điều khiển đọc từ trên xuống là đọc đúng dòng chảy xử lý.
        """
        out: list[dict[str, Any]] = []
        default = cls()
        for f in fields(cls):
            k: Knob | None = f.metadata.get("knob")
            if k is None:
                continue
            v = getattr(default, f.name)
            out.append({
                "key": f.name,
                "label": k.label,
                "label_en": k.label_en,
                "group": k.group,
                "unit": k.unit,
                "help": k.help,
                "help_en": k.help_en,
                "min": k.lo, "max": k.hi, "step": k.step,
                "default": list(v) if isinstance(v, tuple) else v,
                "kind": "range" if isinstance(v, (int, float)) else "list",
            })
        return out

    @classmethod
    def groups_meta(cls) -> dict[str, dict[str, str]]:
        return dict(GROUP_META)

    def to_json(self, indent: int = 2) -> str:
        d = {f.name: (list(getattr(self, f.name)) if isinstance(getattr(self, f.name), tuple)
                      else getattr(self, f.name)) for f in fields(self)}
        return json.dumps(d, indent=indent, ensure_ascii=False)

    def save(self, path: str | Path) -> None:
        Path(path).write_text(self.to_json(), encoding="utf-8")

    @classmethod
    def load(cls, path: str | Path) -> "EngineTuning":
        raw = json.loads(Path(path).read_text(encoding="utf-8"))
        return cls.from_dict(raw)

    @classmethod
    def from_dict(cls, raw: dict[str, Any]) -> "EngineTuning":
        """
        Nạp cấu hình, BỎ QUA khoá lạ và KẸP giá trị vào khoảng hợp lệ.

        Control Center ghi thẳng file này, và một giá trị ngoài khoảng sẽ làm engine sinh ra
        kết quả vô nghĩa thay vì báo lỗi — nên kẹp ở cửa vào chứ không tin vào cửa ra.
        """
        kwargs: dict[str, Any] = {}
        for f in fields(cls):
            if f.name not in raw:
                continue
            k: Knob | None = f.metadata.get("knob")
            v = raw[f.name]
            if isinstance(v, list):
                v = tuple(float(x) for x in v)
                if k:
                    v = tuple(min(max(x, k.lo), k.hi) for x in v)
            elif isinstance(v, (int, float)) and k:
                v = min(max(float(v), k.lo), k.hi)
                if isinstance(getattr(cls(), f.name), int):
                    v = int(round(v))
            kwargs[f.name] = v
        return cls(**kwargs)


DEFAULT = EngineTuning()
