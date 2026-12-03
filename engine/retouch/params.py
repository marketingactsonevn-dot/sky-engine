"""
Toàn bộ tham số của một lần chỉnh ảnh — và KHÔNG có gì khác.

Đây chính là schema của file preset. Một preset là bản JSON của `RetouchParams`,
nặng vài KB, không chứa pixel nào. Đó là lý do preset copy được sang ảnh khác và
sync hàng loạt được — thứ mà một model generative không làm nổi.

QUY ƯỚC HAI KIỂU SLIDER, đọc ra từ UI Evoto và tuân thủ nghiêm ngặt:

    unipolar  0 .. 100      retouch (xoá mụn, giảm quầng thâm, làm mịn)
    bipolar  -100 .. 100    warp   (bóp mặt, chỉnh dáng)

Núm bipolar nằm giữa thanh trượt, unipolar nằm bên trái. Nhìn vào vị trí núm là
biết slider đó làm gì. Trộn hai kiểu lên cùng một thanh là cách nhanh nhất khiến
người dùng mất phương hướng.

ĐƠN VỊ CỦA MỌI BIÊN ĐỘ WARP LÀ **IPD** (khoảng cách hai đồng tử), không phải pixel.
Xem `reshape.SLIDERS`. Nhờ vậy cùng một preset cho kết quả giống hệt nhau trên ảnh
1080px và ảnh 6000px, và trên mặt to hay mặt nhỏ trong khung.
"""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field, fields, is_dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any, get_args, get_origin, get_type_hints

# Hai nhóm nét cọ sống trong module xử lý của chúng, không khai lại ở đây: `HealStroke` và
# `LiquifyStroke` là dataclass có nghĩa với thuật toán (mask, trường vận tốc), và chép một bản
# thứ hai vào params là cách chắc chắn nhất để hai bản trôi khỏi nhau. `_item_dataclass` bên
# dưới đọc được `list[Dataclass]`, nên `from_dict` dựng lại đúng kiểu.
from .healing import HealParams
from .liquify import LiquifyParams
from .localmask import LocalParams
# Bản khai «loại phép / quy tắc tỉ lệ» của từng trường nhóm chuỗi màu (HM-RT-25) — `metadata=khai(...)`
# trên trường; luật + từ vựng ở đầu `khai_loai.py`. Thêm trường vào nhóm chuỗi màu mà không khai ⇒
# `npm run check:retouch:khai-loai` đỏ đúng tên trường (engine coi nó là không gian: chậm, không sai).
from .khai_loai import DIEM, KHONG_GIAN, TI_LE_ANH, khai


# --------------------------------------------------------------------------------------
# Các nhóm tham số
# --------------------------------------------------------------------------------------


@dataclass
class RestoreParams:
    """
    PHỤC HỒI CHI TIẾT (04/09) — hai núm của `retouch/face_restore.py`, cả hai unipolar 0..100.

    NHÓM RIÊNG, KHÔNG NHÉT VÀO `SkinParams`, và lý do là một lời hứa với người dùng: mọi núm của
    `skin` LÀM MỀM hoặc TÔ LẠI những gì đang có; hai núm này DỰNG LẠI thứ không còn trong file.
    Đó là hai loại thao tác khác nhau về bản chất (một cái không thể sai danh tính, một cái thì
    có thể), nên chúng phải ở hai chỗ để không ai kéo nhầm.

    CẢ HAI MẶC ĐỊNH 0. Một model dựng lại khuôn mặt KHÔNG được tự bật: ảnh của khách phải giống
    khách, và quyết định «cho phép mạng vẽ lại mắt» là của người ngồi máy, không phải của preset.
    Đó cũng là lý do năm preset chủ thể (`SUBJECT_PRESETS`) không nhắc tới nhóm này.
    """

    #: Hoà toàn khuôn mặt (trong vòng viền mặt) với bản mạng dựng lại.
    face_detail: float = 0.0
    #: Chỉ trong vùng DA (`faceparse` đã trừ sẵn mắt/mày/môi/răng), và pha yếu hơn — engine nhân
    #: thêm `face_restore._HE_SO_DA`. Cùng MỘT lượt suy diễn với núm trên, không phải model thứ hai.
    skin_detail: float = 0.0


@dataclass
class BlemishParams:
    """Xoá khuyết điểm. Tất cả unipolar 0..100."""

    # Tóc con rơi trên da: detector đường dài model-assisted + vá hai dải tần.
    stray_hair: float = 0.0

    # Master + hai sub-slider. Evoto tách Freckles/Acne bằng kênh a* trong Lab:
    # mụn viêm đỏ có a* cao, tàn nhang nâu melanin có b* cao. Xem `blemish.classify`.
    blemish_amount: float = 0.0
    acne_weight: float = 100.0
    freckle_weight: float = 100.0

    # Nốt ruồi MẶC ĐỊNH TẮT. Nốt ruồi là đặc điểm nhận diện của một người,
    # xoá mặc định là quyết định thay họ.
    remove_moles: bool = False

    # Bóng dầu. Phải chừa lại một phần, xoá sạch thì mặt bệt như tượng —
    # `shine.py` chặn ở 85% và không cho hơn.
    reduce_shine: float = 0.0

    dark_circles: float = 0.0
    eye_bags: float = 0.0

    nostril_cleanup: float = 0.0
    #: Reduces dry-lip TEXTURE/FLAKES. It sits in the blemish group (Retouch tab), not Makeup,
    #: by Boss order ("Retouch must also reduce lip texture"). It is also the right place: lip
    #: care comes BEFORE lipstick, and people without lipstick need it too.
    #: Engine: `makeup.lip_flakes()` — thuật toán sống trong makeup.py vì mask môi ở đó, nhưng
    #: tham số thì ở đây. Xem chú thích hàm để biết vì sao vảy sáng và rãnh tối bị xử khác nhau.
    lip_flakes: float = 0.0

    #: CHỌN TỪNG ĐỐM (SPOT-01, 18/09) — những đốm bộ dò định xoá mà Boss đã TẮT bằng tay. Mảng
    #: phẳng `[x, y, r, …]`: tâm theo tỉ lệ 0..1 của KHUNG CHƯA BIẾN ĐỔI, `r` theo tỉ lệ cạnh dài
    #: — danh tính HÌNH HỌC, không bao giờ là chỉ số trong danh sách dò (danh sách ấy sắp theo
    #: `score` và đổi theo khổ ảnh). Luật ghép + dung sai: `spotpick.match`. Rỗng = đường cũ,
    #: trùng bit. Nằm ở ĐÂY chứ không ở `LocalParams` vì mọi trường của `blemish` tự vào khoá
    #: `PortraitCache` và khoá `da_som` — đặt chỗ khác là bấm tắt một đốm mà khung xem đứng im.
    #: CHỈ LOẠI TRỪ: không có «ép xoá» một nốt ruồi đang được giữ — đó là việc của `remove_moles`.
    spots_off: list[float] = field(default_factory=list)


@dataclass
class WrinkleParams:
    """
    Nếp nhăn theo vùng giải phẫu. Tất cả unipolar 0..100.

    KHÔNG dùng blur. Nếp nhăn là đường tối thuôn dài ở dải tần trung — dò bằng
    Frangi vesselness filter (thuật toán y khoa vốn để dò mạch máu, cùng dạng bài
    toán) rồi giảm biên độ CHỈ ở dải trung. Lỗ chân lông nằm ở dải cao, giữ nguyên.
    """

    forehead: float = 0.0
    eleven_lines: float = 0.0  # hai vệt dọc giữa hai chân mày
    eye_wrinkles: float = 0.0
    nasal: float = 0.0
    smile_line_l: float = 0.0  # L/R riêng — mặt không đối xứng, ảnh 3/4 càng lệch
    smile_line_r: float = 0.0
    cheek: float = 0.0
    marionette: float = 0.0
    perioral: float = 0.0
    neck: float = 0.0


@dataclass
class SkinParams:
    """Lõi của app. Xem `freqsep.py` và `dodgeburn.py`."""

    # Frequency separation. Giá trị mặc định của Evoto là High 10 / Low 50 —
    # động vào low-freq mạnh, gần như không đụng high-freq. Giữ nguyên tỷ lệ đó.
    freq_sep: float = 0.0
    high_frequency: float = 10.0
    low_frequency: float = 50.0

    textured_smoothing: float = 0.0
    skin_softening: float = 0.0

    # PHƯƠNG PHÁP của thanh `freq_sep` (HM-RT-21, 24/09): "freqsep" = tách tần số hai dải (mặc định, hành vi
    # cũ trùng bit) · "cbdl" = tháp à trous sáu tầng (`cbdl.py`). Ở "cbdl", `freq_sep` là cường độ chung và
    # ba thanh dưới là tỉ lệ dành cho từng cặp tầng; `high_frequency`/`low_frequency` không được đọc. Ba
    # thanh chỉ được đọc ở "cbdl" — mặc định khác 0 của chúng không đổi pixel nào khi phương pháp là "freqsep".
    smooth_method: str = "freqsep"
    cbdl_fine: float = 0.0     # tầng 1–2: lỗ chân lông, vân da — 0 = giữ nguyên
    cbdl_mid: float = 70.0     # tầng 3–4: đốm, thâm, loang nhỏ
    cbdl_coarse: float = 30.0  # tầng 5–6: loang lớn, da không đều màu

    # Dodge & Burn tự động.
    even: float = 0.0  # làm đều sắc độ
    sculpt: float = 0.0  # tạo khối — thứ khiến ảnh trông "đắt tiền"
    sculpt_features: float = 80.0
    sculpt_contours: float = 80.0

    # Kết cấu bề mặt: None | Matte | Satin | Dewy
    texture_preset: str = "none"
    glossiness: float = 0.0  # bipolar
    texture: float = 0.0  # bipolar
    clarity: float = 0.0  # unipolar

    # Grain trả lại sau khi làm mịn. KHÔNG PHẢI trang trí: vùng da mịn tuyệt đối
    # nằm cạnh vùng nền còn noise là dấu hiệu lộ liễu nhất của ảnh đã qua xử lý.
    # `pipeline` tự đo noise của ảnh gốc và khớp lại nếu để `grain_match=True`.
    grain_match: bool = True
    grain_amount: float = 0.0  # 0 = tự động khớp


@dataclass
class SkinToneParams:
    unify_face: float = 0.0
    unify_body: float = 0.0
    temperature: float = 0.0  # bipolar
    tint: float = 0.0  # bipolar
    radiance: float = 0.0
    rosy: float = 0.0  # bipolar


@dataclass
class LightParams:
    """
    ÁNH SÁNG 3D — xem `relight.py`. Nhóm RIÊNG chứ không nhét vào `SkinParams`, vì hai núm này
    là hai cỗ máy khác hẳn D&B: chúng đọc CHIỀU SÂU của cả chủ thể, không đọc mask vùng mặt.

    HAI NÚM HƯỚNG LÀ ĐỘ, ĐÃ QUY VỀ THANG SLIDER −100..100. Quy đổi sang độ nằm ở MỘT chỗ duy
    nhất (`pipeline._anh_sang_3d`, qua `GOC_TOI_DA`) — preset lưu con số của thanh trượt, đúng
    như mọi nhóm khác, nên một lần đổi biên góc không làm preset cũ đọc ra hướng đèn khác.
    """

    #: Cường độ ngọn đèn ảo, unipolar. 0 = KHÔNG ĐỤNG MỘT BIT NÀO của ảnh.
    relight: float = 0.0
    #: Đèn sang trái/phải khung, bipolar. 0 = trùng trục ống kính.
    light_yaw: float = 0.0
    #: Đèn cao/thấp, bipolar. 0 = ngang tầm mắt.
    light_pitch: float = 0.0
    #: Độ mềm của đường chuyển sáng-tối, unipolar. Mặc định 30 ≈ một softbox cỡ vừa: đèn cứng
    #: tuyệt đối (0) gần như không ai dùng cho chân dung, và mặc định phải là chỗ người ta ở.
    light_softness: float = 30.0
    #: Khử bóng đổ trên da, unipolar. 0 = không đụng bit nào.
    shadow_removal: float = 0.0
    #: LÀM DỊU ĐÈN CÓ SẴN (05/09), unipolar. 0 = không đụng bit nào. Nửa còn lại của «dời đèn»:
    #: san phần sáng-tối CÓ HƯỚNG mà đèn của buổi chụp để lại trên khối chủ thể (khớp Lambert trên
    #: pháp tuyến từ chiều sâu, nhân theo tỉ lệ ở tần số thấp) — xem `relight.lam_diu_den_co_san`.
    #: CUỐI danh sách để preset cũ đọc từ trên xuống không xáo trộn (cùng lệ `MakeupGroups`).
    neutralize: float = 0.0


@dataclass
class HairRestoreParams:
    """
    PHỤC HỒI TÓC (05/09, feedback R2 §3.2) — hai núm của `retouch/hairrestore.py`, unipolar 0..100.

    NHÓM RIÊNG, CẠNH `skin`, không nằm trong `makeup.hair` (nhuộm) dù cùng ăn một mặt nạ tóc:
    nhuộm là TRANG ĐIỂM (đổi màu theo ý), còn đây là SỬA (trả lại mái tóc như nó vốn có, không
    thêm màu). Cùng lý do `RestoreParams` tách khỏi `SkinParams`. Cả hai mặc định 0 = không đụng
    một bit nào; không preset chủ thể nào chạm nhóm này.
    """

    #: Làm MƯỢT: trải nhiễu ngang sợi dọc theo hướng sợi đo được (structure tensor), gate theo độ
    #: kết dính — vùng tóc rối không có hướng thì không bị vuốt.
    smooth: float = 0.0
    #: Làm DÀY: chỗ da đầu lộ qua tóc mỏng được kéo về màu tóc lân cận. Tự TẮT khi màu tóc quá
    #: gần màu da (`hairrestore.FILL_SEP_LAB`) — thà không làm còn hơn nhuộm cả mái thành màu da.
    fullness: float = 0.0


@dataclass
class ReshapeParams:
    """
    Bóp mặt. TẤT CẢ bipolar -100..100.

    Tên trường khớp 1-1 với khoá trong `reshape.SLIDERS`, nơi định nghĩa vùng
    control point, hướng dịch và biên độ tối đa của từng slider. Thêm một slider
    mới = thêm một dòng ở đó và một trường ở đây, không phải viết code xử lý mới.

    Hậu tố `_l` / `_r` là trái/phải RIÊNG BIỆT. UI ghép chúng thành một cặp có nút
    khoá đồng bộ; engine không biết gì về chuyện khoá đó.
    """

    # --- Head Pose ---
    # NGOẠI LỆ so với đoạn trên: ba trường này KHÔNG có mặt trong `reshape.SLIDERS`. Chúng không
    # phải một vùng bị kéo mà là phép xoay CẢ KHỐI ĐẦU, dựng riêng trong `headpose.py` từ toạ độ
    # 3D của lưới — không có "vùng control point" hay "hướng dịch" nào để khai ở bảng kia.
    head_pitch: float = 0.0   # + = ngẩng lên
    head_yaw: float = 0.0     # + = quay sang phải ảnh
    head_roll: float = 0.0    # + = nghiêng theo chiều kim đồng hồ

    # --- Face Shape ---
    face_l: float = 0.0
    face_r: float = 0.0
    temple_l: float = 0.0
    temple_r: float = 0.0
    cheekbone_l: float = 0.0
    cheekbone_r: float = 0.0
    jaw_l: float = 0.0
    jaw_r: float = 0.0
    face_size: float = 0.0
    v_shape_l: float = 0.0
    v_shape_r: float = 0.0
    jaw_length: float = 0.0
    face_width_l: float = 0.0
    face_width_r: float = 0.0
    chin_taper: float = 0.0
    chin_length: float = 0.0
    chin_shape_l: float = 0.0
    chin_shape_r: float = 0.0
    double_chin: float = 0.0

    # --- Face Ratio (tam đình) ---
    forehead_height: float = 0.0
    midface_length: float = 0.0
    lower_face_length: float = 0.0
    feature_spacing: float = 0.0

    # --- Eyes ---
    eye_size_l: float = 0.0
    eye_size_r: float = 0.0
    eye_height_l: float = 0.0
    eye_height_r: float = 0.0
    eye_width_l: float = 0.0
    eye_width_r: float = 0.0
    #: `eye_distance` CŨ ĐÃ TÁCH ĐÔI tại đúng chỗ này. Thanh chung khai `mirror_pair=True`, tức
    #: mỗi nửa vốn đã nhận trọn `max_disp` chứ không phải nửa nó — nên kéo hai thanh mới cùng một
    #: giá trị cho ĐÚNG ảnh của thanh cũ (đo ở +100: nửa `l` 0.02800 và nửa `r` 0.03500 ở cả hai
    #: bản, trùng khít). Cái mua được là chữa lệch hai mắt, thứ thanh chung không làm nổi.
    #: Preset đã lưu chỉ có khoá `eye_distance` — xem `_LEGACY_SPLIT` ngay trên `RetouchParams`;
    #: thiếu bảng đó thì `_build` bỏ IM LẶNG khoá cũ và người dùng mất trắng chỉnh sửa Eye
    #: Distance mà không một dòng báo.
    eye_distance_l: float = 0.0
    eye_distance_r: float = 0.0
    #: Position trượt DỌC, Distance trượt NGANG — cùng nhóm giải `eye_place`, cùng cơ chế, chỉ
    #: khác `direction`. Dải kéo ±100 (kẹp ở `reshape._KEP`); `max_disp` giữ nghĩa nhân trắc:
    #: ±100 dời mắt 4.7–5.9 px @1600 trong khi lệch mắt tự nhiên hiếm khi quá 1–2 px.
    eye_position_l: float = 0.0
    eye_position_r: float = 0.0
    eye_corner_in_l: float = 0.0
    eye_corner_in_r: float = 0.0
    eye_corner_out_l: float = 0.0
    eye_corner_out_r: float = 0.0
    #: ĐỢT 2 — khai TỪ ĐỢT 1 để preset không phải di trú hai lần; engine lắp 19/09/2026
    #: (`protect.IRIS_SCALES` + `reshape._eyeball_field`, phóng mống mắt ở khổ đầy đủ). Trước đó
    #: hai thanh này chạy ra 0 trên mống mắt, IM LẶNG: `keep_for` nhân `_ramp(d_iris, 0, fh)` = 0
    #: đúng bên trong mống mắt — tầng landmark vẫn "sống" (3.27 px) nên đừng đo ở tầng đó.
    #: CHƯA CÓ HÀNG UI (quyết định hiển thị thuộc Boss — xem đầu `ReshapePanel.tsx`).
    eyeball_size_l: float = 0.0
    eyeball_size_r: float = 0.0
    eye_tilt_l: float = 0.0
    eye_tilt_r: float = 0.0

    # Dedicated eye-only balancing; zero keeps existing recipes unchanged.
    eye_symmetry: float = 0.0

    # --- Eyebrows ---
    brow_length_l: float = 0.0
    brow_length_r: float = 0.0
    brow_height_l: float = 0.0
    brow_height_r: float = 0.0
    brow_tilt_l: float = 0.0
    brow_tilt_r: float = 0.0
    #: Thickness: MỘT thanh trên UI, HAI field ở engine — mỗi bờ một field, vì không có
    #: `direction` nào diễn tả được «đẩy hai bờ của một dải CONG ra xa nhau». Không dùng được
    #: `split_v` để gộp làm một: hai bờ mày có khoảng v CHỒNG NHAU (bờ dưới [−0.305,−0.198], bờ
    #: trên [−0.394,−0.261]) nên không tồn tại mặt phẳng ngang nào tách chúng — đo được `split_v`
    #: cho 282 (ĐỈNH bờ dưới) hệ số −0.052 và 300 (đuôi bờ trên) +0.377, NGƯỢC dấu, tức thanh
    #: "dày lên" sẽ làm MỎNG ĐI đúng ở đỉnh vòm. Lớp UI ghi cùng một giá trị vào cả hai field;
    #: mỗi field đi ±0.016 IPD nên tổng ±0.032 IPD = ±2.0 mm. Phần thưởng miễn phí: về sau muốn
    #: «chỉ độn xuống dưới» (đúng thao tác microblading) thì đã có sẵn hai núm.
    brow_thick_lo_l: float = 0.0
    brow_thick_lo_r: float = 0.0
    brow_thick_up_l: float = 0.0
    brow_thick_up_r: float = 0.0
    brow_distance_l: float = 0.0
    brow_distance_r: float = 0.0
    brow_arch_l: float = 0.0
    brow_arch_r: float = 0.0

    # --- Nose ---
    nose_width: float = 0.0
    nose_bridge_width: float = 0.0
    nose_length: float = 0.0
    nose_tip_size: float = 0.0
    nose_tip_lift: float = 0.0

    # --- Mouth ---
    mouth_size: float = 0.0
    mouth_width: float = 0.0
    upper_lip: float = 0.0
    lower_lip: float = 0.0
    mouth_corner_lift: float = 0.0
    #: `mouth_position` là thanh DỌC (UI gọi «Vertical»). GIỮ NGUYÊN TÊN KHOÁ: nó nằm trong
    #: preset `bop-mat-nhe.json`, trong `bench/corpus/baseline/latest.json` 6 chỗ, trong
    #: `protect.TEETH_FOLLOWS` và trong xô `mouth_place` — đổi tên là hỏng preset và TOÀN BỘ mốc
    #: đo corpus. Chỉ nhãn UI đổi.
    mouth_position: float = 0.0
    #: Ba thanh miệng MỚI, không tách L/R: một cái miệng là MỘT vật vắt qua đường giữa, tách đôi
    #: nó sinh ra mối nối ngay trên nhân trung.
    #: `mouth_shift` VUÔNG GÓC với `mouth_position`, không chồng nó — ±0.030 IPD = 1.90 mm, đúng
    #: ngưỡng người thường bắt đầu đọc ra "miệng lệch" (2.0–3.0 mm). Dương = sang TRÁI người.
    mouth_shift: float = 0.0
    #: ±3.0°, quay quanh landmark 13 (stomion). KHÁC `mouth_corner_lift` ở chỗ: corner_lift nhấc
    #: CẢ HAI khoé cùng chiều (biểu cảm cười), thanh này một khoé LÊN một khoé XUỐNG. Dương = dìm
    #: khoé PHẢI của người.
    mouth_tilt: float = 0.0
    #: ±0.016 IPD — NHẤC HAI ĐỈNH cung Cupid, khuyết giữa GHIM 0 nên độ sâu khuyết tăng đúng bằng
    #: biên độ: 1.53 mm → 2.35 mm ở +100, còn 0.71 mm ở −100. Qua mức đó thì cung thành chữ V
    #: nhọn không có ở người (chiều +) hoặc viền son thành đường thẳng (chiều −).
    cupid_bow: float = 0.0

    # Đo độ lệch hai bên rồi kéo về cân đối. 0 = giữ nguyên mặt thật.
    symmetrize: float = 0.0


@dataclass
class ColorParams:
    """Camera-Raw. Chạy trên float32 linear, TRƯỚC mọi thao tác chân dung."""

    temperature: float = field(default=0.0, metadata=khai(DIEM))  # bipolar
    tint: float = field(default=0.0, metadata=khai(DIEM))  # bipolar
    exposure: float = field(default=0.0, metadata=khai(DIEM))  # EV, bipolar -5..5
    #: Brilliance kiểu Apple Photos — đường cong chữ S NGƯỢC có ĐỌC VÙNG XUNG QUANH.
    #: Không phải một thanh tông toàn ảnh nữa: cùng một độ sáng vào, pixel nằm giữa nền sáng bị
    #: kéo xuống mạnh hơn hẳn pixel nằm giữa nền tối (đo trên video iPhone: biên độ 0,140 ở mức
    #: vào 0,66 — LỚN HƠN cả hiệu ứng toàn ảnh 0,053). Xem `color.brilliance`.
    brilliance: float = field(default=0.0, metadata=khai(  # bipolar
        KHONG_GIAN, TI_LE_ANH, ban_kinh="color_brilliance_radius"))
    contrast: float = field(default=0.0, metadata=khai(DIEM))  # bipolar
    highlights: float = field(default=0.0, metadata=khai(DIEM))  # bipolar
    shadows: float = field(default=0.0, metadata=khai(DIEM))  # bipolar
    whites: float = field(default=0.0, metadata=khai(DIEM))  # bipolar
    blacks: float = field(default=0.0, metadata=khai(DIEM))  # bipolar
    texture: float = field(default=0.0, metadata=khai(  # bipolar — local contrast bán kính nhỏ
        KHONG_GIAN, TI_LE_ANH, ban_kinh="color_texture_radius"))
    clarity: float = field(default=0.0, metadata=khai(  # bipolar — local contrast bán kính lớn
        KHONG_GIAN, TI_LE_ANH, ban_kinh="color_clarity_radius"))
    dehaze: float = field(default=0.0, metadata=khai(  # bipolar
        KHONG_GIAN, TI_LE_ANH, ban_kinh="color_dehaze_radius"))
    vibrance: float = field(default=0.0, metadata=khai(DIEM))  # bipolar
    saturation: float = field(default=0.0, metadata=khai(DIEM))  # bipolar
    lut_path: str = field(default="", metadata=khai(DIEM))  # file .cube
    #: Cường độ LUT, 0..100. MẶC ĐỊNH 100 = áp nguyên vẹn, tức đúng hành vi trước khi có trường
    #: này — `apply_cube()` vốn đã nhận `amount=100.0` mặc định và trả thẳng `out` khi a ≥ 1.0,
    #: nên preset cũ (không có khoá này) và preset mới ở 100 cho ra ẢNH TRÙNG BIT.
    #:
    #: Vì sao cần: bộ LUT trong `vendor/luts` — nhất là nhóm melanin — được tác giả dựng trên
    #: footage log của Blackmagic. Áp nguyên độ lên một tấm JPEG đã có gamma là ăn mạnh hơn hẳn
    #: chủ đích gốc. Trước đây lối thoát duy nhất là bỏ LUT hoặc kéo ngược các thanh màu; giờ có
    #: một núm pha loãng đúng chỗ.
    lut_amount: float = field(default=100.0, metadata=khai(DIEM))  # unipolar 0..100
    #: «Bảo vệ da» của Saturation (HM-RT-06), unipolar 0..100. 0 = nhân đều như trước (TRÙNG BIT); > 0 thì
    #: Saturation DƯƠNG nhân da ít hơn theo bộ nhận da Lab (`da_lab.py`) — váy, hoa, phông lên màu, má
    #: đứng yên. Trường PHỤ của `saturation` (`color.TRUONG_PHU`): một mình nó không mở đoạn tuyến tính.
    #: Đứng CUỐI nhóm như `CurveParams.mode` — trường mới ở cuối, khoá cũ giữ nguyên chỉ số.
    saturation_skin_protect: float = field(default=0.0, metadata=khai(DIEM))
    #: GIAI ĐOẠN ÁP LOOK (HM-RT-31): "mau" = LUT đứng CUỐI CHUỖI MÀU như mọi bản trước (TRÙNG BIT) —
    #: tức TRƯỚC son, nhuộm tóc, phông; "cuoi" = LUT dời xuống BƯỚC HOÀN THIỆN MUỘN (sau phông, trước
    #: làm nét — `pipeline._hoan_thien_muon`), nên son/tóc/phông cũng ăn look (đo 24/09: ảnh LUT đen
    #: trắng còn môi đỏ C* 43–47 ở "mau", ≈ 0 ở "cuoi"). Giá trị lạ ⇒ "mau" (`color.giai_doan_look`).
    #: Đặt SAU các trường cũ như `saturation_skin_protect`; không vào khoá đoạn Camera Raw (`color._LUT_FIELDS`).
    lut_stage: str = field(default="mau", metadata=khai(DIEM))
    # ── TÔNG CỤC BỘ (HM-RT-07) — `retouch/tong_cuc_bo.py`. Bảy thanh bipolar, 0 = bỏ qua bước ⇒ trùng
    # bit. KHÔNG GIAN: mặt nạ đọc độ sáng NỀN (guided, bán kính `color_tcb_radius` × cạnh dài), không đọc
    # pixel ⇒ khối LUT lúc kéo tự tắt chúng, app cho cú kéo đi khung nét (bản khai HM-RT-25).
    #: Vùng sáng / vùng tối THEO VÙNG — cùng thang, cùng núm với `highlights`/`shadows`, giữ khối mặt.
    local_highlights: float = field(default=0.0, metadata=khai(
        KHONG_GIAN, TI_LE_ANH, ban_kinh="color_tcb_radius"))
    local_shadows: float = field(default=0.0, metadata=khai(
        KHONG_GIAN, TI_LE_ANH, ban_kinh="color_tcb_radius"))
    #: Cân tông theo dải EV tính từ trắng: −8 · −6 · −4 · −2 · 0 EV; ±100 = ±`color_toneeq_range` khẩu.
    toneeq_m8: float = field(default=0.0, metadata=khai(KHONG_GIAN, TI_LE_ANH, ban_kinh="color_tcb_radius"))
    toneeq_m6: float = field(default=0.0, metadata=khai(KHONG_GIAN, TI_LE_ANH, ban_kinh="color_tcb_radius"))
    toneeq_m4: float = field(default=0.0, metadata=khai(KHONG_GIAN, TI_LE_ANH, ban_kinh="color_tcb_radius"))
    toneeq_m2: float = field(default=0.0, metadata=khai(KHONG_GIAN, TI_LE_ANH, ban_kinh="color_tcb_radius"))
    toneeq_0: float = field(default=0.0, metadata=khai(KHONG_GIAN, TI_LE_ANH, ban_kinh="color_tcb_radius"))


@dataclass
class LevelsKenh:
    """
    MỘT bộ Levels của riêng một kênh (HM-RT-11) — năm con số cùng nghĩa, cùng thang với năm trường đầu
    của `LevelsParams`. Mặc định = đồng nhất: bộ chưa ai chạm không tốn một phép tính (`tonecurve._bo_cham`).
    """

    in_black: float = field(default=0.0, metadata=khai(DIEM))
    in_white: float = field(default=255.0, metadata=khai(DIEM))
    gamma: float = field(default=1.0, metadata=khai(DIEM))
    out_black: float = field(default=0.0, metadata=khai(DIEM))
    out_white: float = field(default=255.0, metadata=khai(DIEM))


@dataclass
class LevelsParams:
    """
    Điểm đen / điểm trắng / gamma, trên thang 0..255 quen thuộc của Photoshop.

    KHÁC với `whites`/`blacks` của Camera Raw: hai thanh kia dịch mềm và có mặt nạ, còn Levels
    là phép ánh xạ tuyến tính cứng giữa hai đầu mút — dân in ấn dùng nó để đặt điểm đen chính
    xác, không phải để "chỉnh cho đẹp". Hai thứ cùng tồn tại trong Lightroom vì chúng khác việc.

    XẾP CHỒNG BỐN BỘ (HM-RT-11 — học Compositor, MIT, `Document/Levels.swift`): năm trường đầu là bộ
    CHUNG, áp cho kênh `channel`; ba bộ `r`/`g`/`b` áp riêng từng kênh và chạy TRƯỚC bộ chung (thứ tự của
    Photoshop/Compositor — ống hút đen/trắng/xám ghi vào bộ kênh, bộ chung nắn tông chung sau đó). KHÔNG DI TRÚ:
    công thức cũ (không khoá r/g/b, `channel` ∈ r/g/b) đọc lên đúng nghĩa cũ vì ba bộ mặc định đồng nhất ⇒ bảng
    tra trùng từng bit (gate `test_levels_xep_chong.py`). App chuẩn hoá bộ cũ sang bộ kênh lúc GHI
    (`app/src/lib/levelsXepChong.ts`) — một phép đổi dạng không đổi pixel, nên engine không cần bản sao của nó.
    """

    in_black: float = field(default=0.0, metadata=khai(DIEM))      # 0..255
    in_white: float = field(default=255.0, metadata=khai(DIEM))
    gamma: float = field(default=1.0, metadata=khai(DIEM))         # 0.10 .. 10.0
    out_black: float = field(default=0.0, metadata=khai(DIEM))
    out_white: float = field(default=255.0, metadata=khai(DIEM))
    #: Kênh áp dụng của bộ CHUNG: "rgb" (chung) hoặc riêng "r"/"g"/"b" (dạng cũ trước HM-RT-11; app mới luôn
    #: ghi "rgb" — bộ riêng một kênh nay nằm ở ba trường dưới).
    channel: str = field(default="rgb", metadata=khai(DIEM))
    #: Ba bộ riêng từng kênh (HM-RT-11). Đứng CUỐI nhóm — trường mới ở cuối, khoá cũ giữ nguyên chỉ số.
    r: LevelsKenh = field(default_factory=LevelsKenh)
    g: LevelsKenh = field(default_factory=LevelsKenh)
    b: LevelsKenh = field(default_factory=LevelsKenh)


@dataclass
class CurveParams:
    """
    Đường cong tông. Mỗi kênh là danh sách điểm điều khiển PHẲNG [x0,y0,x1,y1,...] trong 0..1.

    Phẳng chứ không phải danh sách cặp: JSON preset phải đọc được bằng mắt và diff được bằng
    git. Mặc định là hai điểm ở hai đầu, tức đường chéo — KHÔNG đổi gì, giữ đúng bất biến
    "preset rỗng không đổi một pixel nào".
    """

    rgb: list[float] = field(default_factory=lambda: [0.0, 0.0, 1.0, 1.0], metadata=khai(DIEM))
    r: list[float] = field(default_factory=lambda: [0.0, 0.0, 1.0, 1.0], metadata=khai(DIEM))
    g: list[float] = field(default_factory=lambda: [0.0, 0.0, 1.0, 1.0], metadata=khai(DIEM))
    b: list[float] = field(default_factory=lambda: [0.0, 0.0, 1.0, 1.0], metadata=khai(DIEM))

    # ── ĐƯỜNG CONG THAM SỐ ────────────────────────────────────────────────────────────────
    # Bốn thanh trượt thay cho việc kéo điểm. Không phải phiên bản rút gọn của đường cong
    # điểm ở trên mà là công cụ KHÁC: Lightroom có cả hai vì chúng dùng cho hai việc.
    # Đường cong điểm cho toàn quyền và cho phép làm hỏng ảnh; đường cong tham số bị chặn
    # trong một vùng luôn ĐƠN ĐIỆU, nên kéo hết cỡ vẫn không đảo tông.
    #
    # Cộng dồn vào cùng một bảng tra 65536 nấc với `rgb`, nên chi phí lúc chạy bằng KHÔNG.
    para_highlights: float = field(default=0.0, metadata=khai(DIEM))   # bipolar
    para_lights: float = field(default=0.0, metadata=khai(DIEM))       # bipolar
    para_darks: float = field(default=0.0, metadata=khai(DIEM))        # bipolar
    para_shadows: float = field(default=0.0, metadata=khai(DIEM))      # bipolar

    # Ba mốc chia bốn vùng, 0..1. Kéo được như trong Lightroom (ba tay cầm dưới khung).
    split_shadow: float = field(default=0.25, metadata=khai(DIEM))
    split_mid: float = field(default=0.50, metadata=khai(DIEM))
    split_highlight: float = field(default=0.75, metadata=khai(DIEM))

    # ── CHẾ ĐỘ ÁP (HM-RT-04) ─────────────────────────────────────────────────────────
    #: Cách áp đường RGB + đường tham số lên một pixel. "standard" = từng kênh riêng như mọi bản
    #: trước (trùng bit — kéo S-curve thì da ngả cam). "filmlike" = giữ sắc độ: đường cong cho kênh
    #: lớn nhất và nhỏ nhất, kênh giữa nội suy. "luminance" = chỉ đổi độ sáng (Rec.709), giữ chênh
    #: lệch giữa các kênh. Ba đường R/G/B luôn áp từng kênh. Giá trị lạ ⇒ "standard". Không nâng
    #: recipe: trường mới, mặc định = hành vi cũ. Xem `tonecurve.build_tone`.
    mode: str = field(default="standard", metadata=khai(DIEM))


@dataclass
class HSLBand:
    """Một dải màu: chỉnh sắc, độ rực, độ sáng. Tất cả bipolar."""

    hue: float = field(default=0.0, metadata=khai(DIEM))
    saturation: float = field(default=0.0, metadata=khai(DIEM))
    luminance: float = field(default=0.0, metadata=khai(DIEM))


@dataclass
class HSLParams:
    """
    Tám dải màu, đúng bộ của Lightroom Color Mixer.

    Tám chứ không phải sáu: `orange` và `aqua` tách riêng là có lý do thực dụng — orange LÀ
    tông da, và tách nó ra khỏi red/yellow là cách duy nhất chỉnh được bầu trời hay áo mà không
    kéo theo da người.
    """

    red: HSLBand = field(default_factory=HSLBand)
    orange: HSLBand = field(default_factory=HSLBand)      # tông da
    yellow: HSLBand = field(default_factory=HSLBand)
    green: HSLBand = field(default_factory=HSLBand)
    aqua: HSLBand = field(default_factory=HSLBand)
    blue: HSLBand = field(default_factory=HSLBand)
    purple: HSLBand = field(default_factory=HSLBand)
    magenta: HSLBand = field(default_factory=HSLBand)


@dataclass
class SharpenParams:
    """
    Làm nét kiểu Camera Raw — BỐN núm, không phải một.

    Một núm "Sharpness" là thứ mọi app rẻ tiền đều có và là lý do ảnh của chúng trông rỗ: làm
    nét đều tay thì vùng da mịn nhận đúng lượng nét như sợi mi, và nhiễu ở vùng tối được khuếch
    đại y như chi tiết thật. Bốn núm của Lightroom tồn tại vì chúng tách được bốn câu hỏi khác
    nhau, và `masking` là núm quan trọng nhất trong chân dung.
    """

    amount: float = 0.0        # 0..150 — cường độ
    radius: float = 1.0        # 0.5..3.0 — bề rộng viền nét, THEO TỈ LỆ ẢNH chứ không pixel
    detail: float = 25.0       # 0..100 — bao nhiêu phần chi tiết nhỏ được cho qua
    masking: float = 0.0       # 0..100 — che vùng PHẲNG, chỉ làm nét chỗ có cạnh
    #: HM-RT-20 — "usm" (mặc định, trùng bit mọi preset cũ) · "rld" (giải chập Richardson–Lucy: radius
    #: thành σ PSF bằng pixel ẢNH GỐC, detail thành số vòng — `sharpen.sigma_rl`). Giá trị lạ ⇒ usm.
    method: str = "usm"
    #: HM-RT-20 — ngưỡng 0..100: bỏ qua biên độ chi tiết nhỏ (nhiễu, vân da mịn). 0 = tắt.
    threshold: float = 0.0
    #: HM-RT-20 — khống chế quầng 0..100: kẹp phần vượt khoảng [min, max] láng giềng. 0 = tắt.
    halo: float = 0.0


@dataclass
class NoiseParams:
    """
    Hai việc NGƯỢC NHAU trong cùng một nhóm, và để chung là có chủ ý.

    Khử nhiễu làm phẳng; thêm nhiễu làm nhám. Người dùng gần như luôn dùng cả hai trên một tấm:
    khử sạch nhiễu cảm biến rồi rải lại một lớp hạt ĐỀU lên trên. Tách chúng ra hai tab thì họ
    phải nhảy qua lại để cân, mà cân giữa hai thứ này chính là toàn bộ công việc.
    """

    # ── KHỬ NHIỄU ────────────────────────────────────────────────────────────────────────
    luminance: float = 0.0          # 0..100
    luminance_detail: float = 50.0  # giữ lại bao nhiêu chi tiết khi làm phẳng
    color: float = 0.0              # 0..100 — nhiễu MÀU, loại rẻ nhất để xoá và tệ nhất để giữ
    color_detail: float = 50.0
    #: HM-RT-22 — CÁCH khử màu của thanh `color`: "guided" (mặc định, trùng bit mọi preset cũ) · "wavelet"
    #: (à trous + ngưỡng MAD từng tầng, cho ảnh ISO 3200–12800 — `noise_wavelet.py`). Giá trị lạ ⇒ guided.
    chroma_method: str = "guided"
    #: HM-RT-22 — khử ĐIỂM XUNG 0..100 (pixel nóng, bụi li ti trên phông tối). 0 = tắt. Chạy TRƯỚC khử màu/sáng.
    impulse: float = 0.0

    # ── THÊM NHIỄU ───────────────────────────────────────────────────────────────────────
    #: film = hạt có kích thước, bám theo độ sáng · digital = nhiễu cảm biến đều · mono = chỉ
    #: kênh sáng, không đụng màu. Ba loại vì chúng cho ba cảm giác khác hẳn nhau.
    grain_kind: str = "film"
    grain_amount: float = 0.0       # 0..100
    grain_size: float = 25.0        # 0..100
    grain_roughness: float = 50.0   # 0..100

    # ── KHỬ VIỀN MÀU (HM-RT-23) ──────────────────────────────────────────────────────────
    #: Khử viền màu tím/lục quang sai sắc quanh mép tương phản cao (bảo vệ da & môi). 0 = tắt.
    defringe: float = 0.0
    #: Bề rộng vùng viền (0.5..5.0 px ở khung 1600 px, tự tỉ lệ theo cạnh dài ảnh).
    defringe_radius: float = 1.5


@dataclass
class VignetteParams:
    """
    Vignette SAU KHI CẮT — thao tác tạo hình, không phải hiệu chỉnh ống kính.

    Năm núm chứ không một, và mỗi núm trả lời một câu hỏi khác nhau: đậm bao nhiêu, bắt đầu từ
    đâu, hình gì, mép mềm cỡ nào, và có tha cho vùng sáng không. Một núm "Vignette" duy nhất là
    thứ mọi bộ lọc điện thoại đều có, và là lý do chúng trông giống nhau hết.
    """

    amount: float = 0.0        # bipolar — âm làm tối góc, dương làm sáng
    midpoint: float = 50.0     # 0..100 — hiệu ứng bắt đầu ăn vào từ bán kính nào
    roundness: float = 0.0     # bipolar — âm bám hình khung, dương về phía tròn
    feather: float = 50.0      # 0..100 — bề rộng vùng chuyển
    highlights: float = 0.0    # 0..100 — tha vùng sáng khỏi bị kéo tối


@dataclass
class GradeWheel:
    """
    Một bánh xe Color Grading: chọn MỘT sắc độ rồi quyết định đổ bao nhiêu vào một vùng tông.

    `hue` là góc tuyệt đối 0..360 chứ không bipolar — đây là toạ độ trên bánh xe, không phải
    lượng chỉnh. `sat` 0 nghĩa là bánh xe TẮT dù `hue` bằng bao nhiêu, đúng như kéo chấm về
    tâm bánh xe.
    """

    hue: float = field(default=0.0, metadata=khai(DIEM))          # 0..360, góc trên bánh xe
    sat: float = field(default=0.0, metadata=khai(DIEM))          # 0..100, bán kính từ tâm
    lum: float = field(default=0.0, metadata=khai(DIEM))          # bipolar, nâng/hạ riêng vùng tông này


@dataclass
class ColorGradingParams:
    """
    Bốn bánh xe kiểu Lightroom — công cụ tạo "chất phim" mà Split Toning cũ không làm nổi.

    Split Toning chỉ có hai đầu sáng/tối. Bốn bánh xe tách được vùng TRUNG GIAN ra, và trung
    gian chính là nơi tông da sống — muốn ám xanh vùng tối mà da vẫn sạch thì bắt buộc phải
    có bánh xe riêng cho trung gian.

    `blending` và `balance` không phải trang trí: chúng quyết định RANH GIỚI giữa ba vùng.
    Thiếu chúng thì mọi ảnh dùng chung một điểm cắt, và ảnh high-key với ảnh low-key sẽ nhận
    hai kết quả hoàn toàn khác nhau từ cùng một bộ số.
    """

    shadows: GradeWheel = field(default_factory=GradeWheel)
    midtones: GradeWheel = field(default_factory=GradeWheel)
    highlights: GradeWheel = field(default_factory=GradeWheel)
    #: Bánh xe TOÀN CỤC — phủ đều mọi vùng tông, không qua mặt nạ. Lightroom gọi là "Global".
    master: GradeWheel = field(default_factory=GradeWheel)

    blending: float = field(default=50.0, metadata=khai(DIEM))    # 0..100 — độ rộng vùng chồng lấn giữa ba mặt nạ
    balance: float = field(default=0.0, metadata=khai(DIEM))      # bipolar — dịch điểm cắt sáng/tối


@dataclass
class CalibrationParams:
    """
    Hiệu chỉnh ba màu gốc — thứ nằm SÂU NHẤT trong chuỗi, chạy ngay sau cân bằng trắng.

    Khác mọi thanh khác ở chỗ nó không chỉnh pixel mà đổi chính ĐỊNH NGHĨA của đỏ/lục/lam:
    một ma trận 3×3 xoay và co ba vector gốc. Vì nó đứng trước, mọi bước sau — kể cả HSL và
    Color Grading — đều làm việc trên hệ màu đã đổi. Đó là lý do phần lớn preset "chất phim"
    bán trên mạng thực chất chỉ là vài con số ở đây.

    Xoay quanh trục xám (1,1,1) nên phép xoay sắc KHÔNG đổi độ sáng của màu gốc.
    """

    shadow_tint: float = field(default=0.0, metadata=khai(DIEM))   # bipolar — lục ↔ hồng, chỉ ở vùng tối
    red_hue: float = field(default=0.0, metadata=khai(DIEM))       # bipolar
    red_sat: float = field(default=0.0, metadata=khai(DIEM))       # bipolar
    green_hue: float = field(default=0.0, metadata=khai(DIEM))     # bipolar
    green_sat: float = field(default=0.0, metadata=khai(DIEM))     # bipolar
    blue_hue: float = field(default=0.0, metadata=khai(DIEM))      # bipolar
    blue_sat: float = field(default=0.0, metadata=khai(DIEM))      # bipolar


@dataclass
class BwParams:
    """
    ĐEN TRẮNG trộn 6 kênh kiểu Photoshop + phủ màu (sepia/cyanotype) — HM-RT-05, `retouch/bw.py`.

    Không phải khử bão hoà: mỗi họ màu chọn MỨC XÁM của riêng nó. Sáu trọng số tính theo % (khoảng
    −200…300 như Photoshop), mặc định là bộ số Photoshop 40/60/40/60/20/80 — lý do da (đỏ/vàng) và lá
    cây (lục) tách nhau trên ảnh xám mà một phép theo độ sáng làm phẳng.

    CHẠY Ở BƯỚC HOÀN THIỆN MUỘN (`pipeline._hoan_thien_muon`: sau phông, sau look «cuối chuỗi», trước
    làm nét) — KHÔNG trong `color.apply`: đặt ở bước màu thì son, má, nhuộm tóc, phông (chạy sau) tô màu
    lại lên ảnh xám. Nhóm NGOÀI chuỗi màu ⇒ kéo nhóm này đi khung nét, không đi khối LUT kéo.

    `on = False` (mặc định) ⇒ bước không chạy, ảnh TRÙNG BIT mọi bản trước — không cần recipe mới.
    """

    #: Bật chuyển đen trắng. Sáu trọng số và phủ màu chỉ có nghĩa khi bật.
    on: bool = field(default=False, metadata=khai(DIEM))
    reds: float = field(default=40.0, metadata=khai(DIEM))       # % — −200..300
    yellows: float = field(default=60.0, metadata=khai(DIEM))
    greens: float = field(default=40.0, metadata=khai(DIEM))
    cyans: float = field(default=60.0, metadata=khai(DIEM))
    blues: float = field(default=20.0, metadata=khai(DIEM))
    magentas: float = field(default=80.0, metadata=khai(DIEM))
    #: Phủ màu: sắc độ 0..360°, độ đậm 0..100 (0 = xám thuần, không phủ). Độ SÁNG giữ đúng mức xám.
    tint_hue: float = field(default=40.0, metadata=khai(DIEM))
    tint_sat: float = field(default=0.0, metadata=khai(DIEM))
    #: Cường độ 0..100 — pha ảnh xám với ảnh màu ngay trước bước này (100 = xám hoàn toàn).
    amount: float = field(default=100.0, metadata=khai(DIEM))


@dataclass
class SelectiveBand:
    """Chỉnh CMYK trong một dải màu, kiểu Selective Color của Photoshop. Bipolar."""

    cyan: float = field(default=0.0, metadata=khai(DIEM))
    magenta: float = field(default=0.0, metadata=khai(DIEM))
    yellow: float = field(default=0.0, metadata=khai(DIEM))
    black: float = field(default=0.0, metadata=khai(DIEM))


@dataclass
class SelectiveColorParams:
    """
    Chín dải, đúng bộ Photoshop. Khác HSL ở chỗ nó làm việc theo MỰC IN chứ không theo sắc độ.

    Vì sao cần cả hai: HSL không đụng được vào vùng trung tính (xám, trắng, đen) vì chúng không
    có sắc độ để dịch. Selective Color thì có `neutrals`, `whites`, `blacks` — đó là cách dân
    chỉnh màu đặt tông cho vùng sáng và vùng tối mà không đụng tới màu da.
    """

    reds: SelectiveBand = field(default_factory=SelectiveBand)
    yellows: SelectiveBand = field(default_factory=SelectiveBand)
    greens: SelectiveBand = field(default_factory=SelectiveBand)
    cyans: SelectiveBand = field(default_factory=SelectiveBand)
    blues: SelectiveBand = field(default_factory=SelectiveBand)
    magentas: SelectiveBand = field(default_factory=SelectiveBand)
    whites: SelectiveBand = field(default_factory=SelectiveBand)
    neutrals: SelectiveBand = field(default_factory=SelectiveBand)
    blacks: SelectiveBand = field(default_factory=SelectiveBand)
    #: "relative" giữ tỉ lệ mực sẵn có, "absolute" cộng thẳng. Photoshop có cả hai.
    mode: str = field(default="relative", metadata=khai(DIEM))


@dataclass
class CropParams:
    """
    Hình học: cắt, xoay, lật, phóng.

    HỘP CẮT ĐO BẰNG TỈ LỆ, KHÔNG BẰNG PIXEL — cùng lý do mọi tham số khác đo theo IPD. Người
    dùng cắt trên proxy 1600px rồi xuất ở 5464px; ghi "cắt từ pixel 240" thì ảnh xuất ra sẽ cắt
    sai chỗ. Ghi 0..1 thì hai bên tự khớp.

    `rect` = (x, y, w, h) trong 0..1 của ảnh SAU khi đã xoay và lật.

    Bước hình học phải chạy CUỐI CÙNG trong chuỗi. Xoay trước thì `faces` và `MaskCache` dựng
    trên ảnh chưa xoay đều lệch, và mỗi nấc của thanh Angle sẽ phải dựng lại toàn bộ cache —
    đúng thứ mà `Session` sinh ra để tránh.
    """

    rect: list[float] = field(default_factory=lambda: [0.0, 0.0, 1.0, 1.0])
    angle: float = 0.0          # độ, -45..45; xoay tự do
    quarter_turns: int = 0      # 0..3, xoay 90° từng nấc — không nội suy nên không mất nét
    flip_h: bool = False
    flip_v: bool = False
    #: Tỉ lệ khung khoá, "" = tự do. Ví dụ "1:1", "4:5", "16:9".
    aspect: str = ""
    #: Thẳng hàng hai mắt tự động — dùng `face.roll` đã đo sẵn.
    # ── SỬA PHỐI CẢNH ─────────────────────────────────────────────────────────────────────
    # Hai núm này là phép biến đổi XẠ ẢNH, không phải affine như xoay/lật/cắt: chúng đổi cả
    # điểm tụ. Chụp ngước lên thì người bị choãi chân, chụp chúc xuống thì đầu to — không có
    # góc xoay nào chữa được, vì đó không phải xoay.
    perspective_v: float = 0.0   # bipolar — nghiêng dọc (chụp ngước / chụp chúc)
    perspective_h: float = 0.0   # bipolar — nghiêng ngang (đứng lệch trục)

    eye_alignment: bool = False
    subject_locate: bool = False


@dataclass
class BackgroundParams:
    """
    Hai nhóm việc KHÁC HẲN nhau, cố ý để chung một tab vì người dùng nghĩ về chúng như một.

    Bốn thanh đầu SỬA cái phông đang có: làm phẳng nếp vải, đều sáng, khử dải, làm mờ. Chúng chỉ
    cần biết đại khái đâu là nền, nên chạy trên mask MediaPipe 256² — rẻ, ~138 ms.

    Nhóm sau THAY HẲN phông, và nó cần một mask ở đẳng cấp khác: đổi nền bằng mask thô là ra ngay
    "ảnh cắt dán", vì cái viền cứng quanh tóc là thứ đầu tiên mắt người bắt được. Nhóm này gọi
    `subject.detect` (BiRefNet 1024², ~9 giây, cache trong `Session`).

    Đó là lý do `mode = "keep"` là mặc định: không ai phải trả 9 giây cho một tấm ảnh mà họ chỉ
    định làm phẳng nếp phông.
    """

    clean_backdrop: float = 0.0  # làm phẳng nếp nhăn phông vải
    unify_lighting: float = 0.0
    debanding: float = 0.0
    #: 0..100 — KHỬ BÓNG NGƯỜI HẮT LÊN PHÔNG (04/09/2026). Không phải bóng trên da: bóng trên da
    #: là `relight.khu_bong_do`, mặt nạ của nó là da và nó cố ý không chạm phông.
    #:
    #: Engine ở `retouch/backdrop_shadow.py`. Nó đo «phông SẼ sáng thế nào nếu không ai đứng
    #: chắn» bằng một mặt đa thức bậc 3 khớp BẤT ĐỐI XỨNG trên vùng nền, rồi trả những chỗ tối
    #: hơn mặt ấy về đúng mức — bằng phép NHÂN, vì bóng đổ trên một mặt khuếch tán là hiện tượng
    #: nhân trên hệ số phản xạ. Ba cổng phải qua hết mới được gọi là bóng: cùng sắc với phông,
    #: biên mềm (có nửa tối), và dính người. Vùng đã chìm quá `TRAN_NANG` đi tiếp qua LaMa.
    #:
    #: MẶC ĐỊNH 0 VÀ ĐƯỜNG KHÔNG-BẬT TRÙNG BIT — có phép thử canh (`test_shadow_backdrop.py`
    #: bài 1). Nó KHÔNG chạy khi đang đổi nền: cái phông cũ đã bị vứt đi rồi.
    shadow_backdrop: float = 0.0

    # ── ĐỘ SÂU TRƯỜNG ẢNH ─────────────────────────────────────────────────────────────────
    # `blur` là thanh "khẩu độ": 0 = khép hết (nét từ đầu tới cuối), 100 = mở hết. Nó KHÔNG
    # thuộc nhóm bốn thanh làm sạch dù nằm cùng file: từ bản này nó chạy trên mặt nạ CHỦ THỂ
    # (BiRefNet + `matting.refine`), không phải mặt nạ nền MediaPipe 256² — xem
    # `background.needs_matte()`. Đo được trên demo_train_7 @1600px: hai mặt nạ lệch nhau
    # trung bình 0.177 (max 0.934) TRONG dải sợi tóc, và ảnh mờ ra khác nhau tới 0.587/1.0.
    blur: float = 0.0
    #: 0..100 — hình khẩu độ. 0 = nhân Gaussian (mặc định, RẺ), 100 = nhân ĐĨA tròn, tức ảnh
    #: thật của một khẩu độ mở. Chỉ khác nhau ở ĐIỂM SÁNG CHÓI: đĩa dựng chúng thành "bóng
    #: bokeh" có mép, Gaussian bôi chúng thành vệt. Phông studio không có điểm chói nào nên
    #: mặc định 0 là đúng; ảnh có đèn dây/nắng lọt lá thì kéo lên. Cùng phương sai ở mọi giá
    #: trị nên kéo thanh này KHÔNG đổi độ mờ, chỉ đổi dáng.
    blur_bokeh: float = 0.0
    #: 0..100 — độ "nở" của điểm sáng. Mờ trong miền luỹ thừa p = 1 + 3·x/100: p = 1 là trung
    #: bình cộng (mặc định, y hệt bản cũ), p càng lớn thì một chấm sáng nhỏ càng giữ được năng
    #: lượng khi trải ra thành vòng bokeh thay vì tan thành xám. p ≈ 2.2 xấp xỉ trộn trong ánh
    #: sáng TUYẾN TÍNH, tức đúng thứ ống kính thật làm.
    blur_highlights: float = 0.0
    #: 0..100 — ĐỘ MỜ CHẠY THEO ĐỘ SÂU THẬT (Đại ca chốt 01/08/2026, mục D1).
    #:
    #: 0 = nền mờ ĐỀU một mức ở mọi khoảng cách, đúng hành vi đợt 1, TRÙNG BIT. 100 = bán kính
    #: bám bản đồ độ sâu của Depth Anything V2 Small: bức tường ngay sau vai mờ ít, cái cây cách
    #: mười mét mờ trọn. Ống kính thật cho vòng mờ tỉ lệ với |1/z − 1/z_nét|, mà model này xuất
    #: thẳng độ sâu NGHỊCH ĐẢO, nên hiệu số thô của nó đã tỉ lệ với bán kính vật lý — không phải
    #: dựng lại thang mét. Xem `background.depth_scale`.
    #:
    #: MẶC ĐỊNH 100, VÀ ĐÂY LÀ MỘT ĐỔI HÀNH VI CÓ CHỦ Ý — nói rõ để không ai phải đi tìm: mọi
    #: preset cũ có `blur > 0` sẽ cho ảnh KHÁC bản đợt 1. Đó chính là thứ D1 yêu cầu ("thêm model
    #: đọc độ sâu thật"); để nó mặc định 0 là dựng xong một tính năng rồi tắt nó đi.
    #:
    #: KHÔNG CÓ MODEL THÌ TỰ LÙI về mờ đều, im lặng và đúng — bản đồ độ sâu tinh chỉnh một phép
    #: mờ vốn đã đúng, nó không phải điều kiện để phép mờ chạy.
    blur_depth: float = 100.0
    #: 0..100 — TRẢ HẠT về vùng nền vừa bị làm mờ (Đại ca chốt 01/08/2026, mục D2: "có, KÈM NÚM
    #: chỉnh riêng").
    #:
    #: Phép mờ xoá SẠCH hạt của hậu cảnh trong khi da và áo còn nguyên. Nền mịn như nhựa nằm cạnh
    #: da còn hạt là dấu hiệu ghép ảnh rõ nhất — rõ hơn cả một cái viền, vì viền thì người ta còn
    #: ngờ là do đèn. 100 = 6/255 độ lệch chuẩn (`background.BG_GRAIN_MAX`), vừa qua mức ồn nhất
    #: mà một tấm studio còn gặp.
    #:
    #: Hạt ĐƠN SẮC và dựng bằng chính `noise.add`, nên nó cùng cỡ ở preview lẫn khổ xuất và trùng
    #: pha với thanh grain toàn ảnh. Xem `background.BG_GRAIN_KIND`.
    #:
    #: MẶC ĐỊNH 15, VÀ CON SỐ NÀY ĐƯỢC ĐO CHỨ KHÔNG CHỌN. Bản đầu em đặt 35 vì "ISO 200–400
    #: nghe hợp lý", rồi nhìn ảnh ra thì nền LẤM TẤM hơn cả bản gốc — tức núm sửa lỗi đang tự
    #: gây ra một lỗi khác. Đo lại: lấy độ lệch chuẩn thông cao (σ = 1) ở các ô 64×64 PHẲNG NHẤT
    #: (phân vị 10) trong vùng nền, ở khổ preview 1600px, rồi dò giá trị núm cho ra ĐÚNG con số
    #: đó trên chính bức ảnh ấy:
    #:
    #:      demo_train_7  0.123 → núm 10      demo_train_20 0.147 → núm 15
    #:      demo_train_44 0.125 → núm 10      demo_train_1  0.118 → núm 10
    #:      demo_train_33 0.204 → núm 20
    #:
    #: Dải 10–20 trên năm tấm studio, nên 15 là giữa dải. Ai chụp ISO cao thì kéo lên — đó là lý
    #: do Đại ca chốt "KÈM NÚM chỉnh riêng" chứ không phải tự động thầm lặng.
    #:
    #: KHÔNG TỰ ĐO RỒI TỰ KHỚP, dù nghe hay hơn: hạt đo ở preview 1600px và hạt đo ở khổ xuất
    #: 5464px là hai con số khác nhau (thu nhỏ là trung bình hoá, nó ĂN nhiễu — đo được 0.32–0.45
    #: ở khổ gốc so với 0.17–0.37 ở 1600 trên cùng sáu tấm), nên một núm "tự khớp" sẽ cho preview
    #: và export hai lượng hạt khác nhau. Đó là hợp đồng mà cả file này dựng lên để giữ.
    blur_grain: float = 15.0

    # ── TÁCH & ĐỔI NỀN ────────────────────────────────────────────────────────────────────
    #: keep = giữ phông gốc · color = màu phẳng · gradient = chuyển sắc · image = ảnh nền khác
    #: transparent = XUẤT RA PNG CÓ KÊNH ALPHA, không ghép lên gì cả
    #:
    #: `transparent` chỉ có nghĩa lúc XUẤT, và chỉ với định dạng PNG. Trên màn hình preview nó
    #: hiện như `color` với màu đang chọn — vì một khung preview là JPEG ba kênh, không mang
    #: alpha được. Xem `pipeline.render_file`.
    mode: str = "keep"
    #: Màu nền mới, BGR 0..1 (thứ tự của OpenCV, không phải RGB — xem `core.py`).
    color: list[float] = field(default_factory=lambda: [1.0, 1.0, 1.0])
    image_path: str = ""
    #: cover = phủ kín, cắt bớt · contain = lọt trong khung, chừa lề · stretch = kéo méo
    fit: str = "cover"
    #: Dịch ảnh nền theo % khung, bipolar. Trước đây tấm nền LUÔN neo ở tâm, và người dùng
    #: không có cách nào đưa đường chân trời của tấm nền xuống dưới vai chủ thể — họ phải sửa
    #: file nền ở app khác rồi tải lại. [x, y]; dương = sang phải / xuống dưới.
    image_offset: list[float] = field(default_factory=lambda: [0.0, 0.0])
    #: Phóng thêm TRÊN NỀN của phép khớp `fit`, %. 100 = đúng như fit tính. 50..300.
    image_zoom: float = 100.0

    # ── CHẤM ĐIỂM XOÁ THÊM ────────────────────────────────────────────────────────────────
    #: Danh sách PHẲNG [x0,y0,r0, x1,y1,r1, …] — mỗi bộ ba là một điểm người dùng chấm lên
    #: PHÔNG để xoá thứ AI dò sót (hạt bụi, vết ố nhỏ). x,y theo tỉ lệ 0..1 của ảnh CHƯA
    #: cắt/xoay (bước phông chạy trước bước hình học); r theo tỉ lệ CẠNH DÀI.
    #:
    #: Phẳng chứ không phải danh sách bộ ba lồng nhau — cùng lý do với `CurveParams`: preset là
    #: JSON phải diff được bằng git và đọc được bằng mắt.
    spots: list[float] = field(default_factory=list)

    # ── NỀN CHUYỂN SẮC ────────────────────────────────────────────────────────────────────
    # Phông studio thật gần như không bao giờ là một màu phẳng tuyệt đối — luôn có một độ dốc
    # sáng từ đèn. Nền phẳng tuyệt đối ghép vào ảnh chụp đèn studio là thứ mắt nhận ra ngay,
    # kể cả khi không nói được vì sao.
    #: linear = dốc thẳng theo một góc · radial = toả tròn từ một tâm
    gradient_kind: str = "linear"
    gradient_from: list[float] = field(default_factory=lambda: [1.0, 1.0, 1.0])   # BGR 0..1
    gradient_to: list[float] = field(default_factory=lambda: [0.45, 0.45, 0.45])
    gradient_angle: float = 90.0        # độ, chỉ dùng cho linear
    gradient_center: list[float] = field(default_factory=lambda: [0.5, 0.42])     # x, y 0..1
    gradient_scale: float = 100.0       # 10..200 — độ trải của dốc

    # ── TINH CHỈNH BIÊN ───────────────────────────────────────────────────────────────────
    # Ba thanh này là thứ phân biệt một bản ghép nhìn được với một bản ghép nhìn ra ngay.
    #: bipolar — âm co biên vào (ăn bớt viền nền còn sót), dương nở biên ra.
    edge_shift: float = 0.0
    #: 0..100 — làm mềm biên. Cần khi nền mới mờ hơn hoặc nét hơn hẳn nền cũ.
    edge_feather: float = 0.0
    #: 0..100 — khử ÁM MÀU nền cũ bám trên chủ thể. Phông xanh làm tóc ám xanh ở rìa; giữ nguyên
    #: rồi ghép lên nền trắng là thấy một viền xanh chạy quanh đầu.
    spill: float = 0.0
    #: 0..100 — cho ÁNH SÁNG của nền mới tràn nhẹ vào rìa chủ thể.
    #:
    #: Thứ phân biệt một bản ghép chuyên nghiệp với một bản dán. Ngoài đời, ánh sáng từ hậu cảnh
    #: luôn liếm vào mép người đứng trước nó — tóc bắt sáng viền, vai có một đường sáng mỏng.
    #: Cắt một người ra khỏi phông trắng rồi dán lên nền tối mà thiếu bước này thì mép người
    #: SẮC như dao, và mắt đọc ra ngay là hai tấm ảnh chồng lên nhau.
    light_wrap: float = 0.0


@dataclass
class LipsParams:
    """
    Lipstick — the main group of the Makeup tab.

    `amount` unipolar 0..100; 100 = the "NATURAL" ceiling (a professional deep tint), not full
    opacity: the real ceiling is the `makeup_max` knob in Control Center, so the whole slider
    range gives usable results. Measured lesson from the Virtual_Makeup repo: alpha 0.2 ADDED
    directly in BGR glared into neon orange — the top half of an uncapped slider is a trap.

    `color` là list BGR 0..1 — ĐÚNG convention `background.color` (thứ tự OpenCV, xem core.py);
    hex↔BGR là việc của UI. Mặc định là "Đỏ gạch" của bảng màu app, nhưng màu KHÔNG làm gì
    khi amount = 0 — đổi màu ở amount 0 không được đổi một pixel nào (gate máy canh điều này).

    MÃ HEX PHẢI TRÙNG KHÍT swatch đầu bảng `APP_LIP_COLORS` bên UI (#A8402F) và phải viết
    dạng n/255: bản đầu để [0.180, 0.227, 0.690] (#B03A2E — một sắc "đỏ gạch" khác) nên hai
    đầu nói hai màu cùng tên mà lệch nhau, và triệu chứng của kiểu lệch này rất khó ngờ —
    mở app thấy đúng, nhưng preset lưu THIẾU khoá `color` (bản cũ, hay người dùng sửa tay)
    thì engine tự điền một màu KHÁC màu swatch đang sáng trên panel. Làm tròn cũng phải
    khớp: `bgrToHex` round-trip qua Math.round, lệch 1/255 là swatch "Đỏ gạch" không bao
    giờ hiện trạng thái đang-chọn.
    """

    amount: float = 0.0
    #: BGR 0..1 — "Đỏ gạch" (#A8402F), swatch đầu bảng son app. Chỉ có nghĩa khi amount > 0.
    color: list[float] = field(default_factory=lambda: [47 / 255, 64 / 255, 168 / 255])
    #: "full" = phủ đều cả môi · "ombre" = son Hàn, đậm từ LÕI quanh khe miệng tan ra viền.
    style: str = "full"
    #: Độ lan của ombre 0..100 — 0 chỉ nhuộm lõi, 100 lan gần kín môi. Chỉ dùng khi style=ombre.
    spread: float = 50.0
    #: tint | matte | gloss | velvet — xem `makeup._lips`. tint là mặc định vì nó thuần a*/b*,
    #: giữ nguyên L* tức giữ nguyên vân môi/bóng gốc — finish trung thực nhất.
    finish: str = "tint"
    #: Cường độ shine 0..100, CHỈ dùng khi finish = "gloss".
    gloss: float = 50.0
    #: Độ lan mờ của viền son RA NGOÀI mép môi 0..100 — dải alpha giảm dần từ mép ra, bề
    #: rộng = edge_soft/100 × núm `makeup_lip_bleed` (IPD). 0 = dừng đúng ở mask lõi (hành
    #: vi bản đợt 1, từng bit). Mặc định 35 chứ không phải 0 vì son THẬT không có mép cắt:
    #: bản đợt 1 đo được lem ở vành 8px chỉ 0.0–1.4/255, tức gần như cắt gọn theo mask, và
    #: đó đúng là thứ Đại ca nhìn ra ngay trên ảnh duyệt ("cần feather mờ mờ lan nhẹ ra ở
    #: phần viền cho tự nhiên"). Đây là tham số HÌNH HỌC của mask nhưng KHÔNG phá MaskCache:
    #: trường khoảng-cách dựng một lần, slider chỉ ngưỡng lại trên nó (xem makeup.py).
    edge_soft: float = 35.0

    reduce_colour: float = 0.0


@dataclass
class BlushParams:
    """
    Blush — COLOURED powder on the cheekbones.

    TWO amplitudes, ONE colour (cheeks and eyes are split left/right, with a sync lock like
    wrinkle). The sides are split because faces are asymmetric and a key light rarely hits both
    cheeks evenly; the colour is shared because nobody wears two blush colours on one face —
    splitting it too would only add a field to get wrong. The sync lock lives ENTIRELY in the UI
    (`PairSlider`); the engine sees two numbers, exactly like the `wrinkle.smile_line_*` pair.

    INDEPENDENT of `tone.rosy` but SHARING its mask: Rosy shifts a* towards the face's own
    natural skin tone, Blush is a powder layer with a CHOSEN colour. The shared mask is
    `MaskCache.frame_region("cheek_l"/"cheek_r")` — the version that follows the REAL FACE FRAME,
    which already fixed the "blush cut off mid-cheek" bug on turned faces.

    PHÉP TRỘN LÀ PHÉP NHÂN, KHÔNG PHẢI PHÉP ĐÈ (xem `makeup._blush`): phấn thật là bột phủ
    lên da, nó LỌC ánh sáng phản xạ chứ không thay thế. Nhân nên mọi lỗ chân lông, mọi vệt
    sáng-tối của gò má đi qua nguyên vẹn theo tỉ lệ; đè một màu phẳng (kiểu `color·a +
    da·(1−a)`) thì đúng chỗ đậm nhất là chỗ da phẳng lì nhất — ra vệt sơn, nhìn là biết.
    """

    amount_l: float = 0.0
    amount_r: float = 0.0
    #: BGR 0..1 — "Hồng đào" (#EF9E8A), swatch đầu bảng má của UI. DÙNG CHUNG cả hai bên.
    #: Viết dạng n/255 vì `bgrToHex` bên UI round-trip qua Math.round: lệch 1/255 là swatch
    #: không bao giờ hiện trạng thái đang-chọn (bài học đã ghi ở `LipsParams.color`).
    color: list[float] = field(default_factory=lambda: [138 / 255, 158 / 255, 239 / 255])

    reduce_l: float = 0.0
    reduce_r: float = 0.0


@dataclass
class BrowParams:
    """
    Dặm mày — tint Lab HẠ L* + dịch sắc trong mask mày (đợt 2).

    ONE amplitude for both sides: brows belong to the "shared" group with lips and hair.

    Không vẽ thêm sợi mày (đó là việc của một model sinh sợi, không phải của một phép
    blend): phép ở đây làm ĐẬM thứ đã có. Xem `makeup._brow` — trọng số theo ĐỘ TỐI của
    chính pixel nên sợi mày (tối hơn da) ăn trước, da giữa sợi ăn sau khi kéo cao, đúng
    thứ tự của cây chì dặm mày thật.

    ĐỔ MỘT MẢNG TỐI LÊN MASK MÀY LÀ RA HAI CON SÂU. Mask mày là một đa giác đặc, còn mày
    thật là những SỢI có da xen giữa; nhuộm đều cả đa giác thì tương phản sợi-với-da bị
    XOÁ chứ không tăng, và mắt người đọc ngay ra hai vệt dán. Nên phép ở đây đo mức sáng
    của chính DA GIỮA SỢI (phân vị cao của L* trong mask) rồi chỉ hạ những pixel TỐI HƠN
    mốc đó — tức là tăng đúng cái tương phản làm nên "sợi".
    """

    amount: float = 0.0
    #: BGR 0..1 — "Nâu lạnh" (#6B5A4E), swatch đầu bảng mày của UI.
    color: list[float] = field(default_factory=lambda: [78 / 255, 90 / 255, 107 / 255])


@dataclass
class HighlightParams:
    """
    Highlight — the TINTED DODGE of Sculpt (one shared region system). Algorithm: `makeup._sculpt_color`.

    CHỈ CÓ amount + color, và đó là cả quyết định kiến trúc: hình dạng vùng (vùng T tức
    trán + sống mũi, và tam giác dưới hai mắt tức đỉnh gò má) đọc THẲNG từ
    `dodgeburn.sculpt_fields()` — cùng một bảng vùng, cùng một `sculpt_blur`, cùng một rào
    viền mặt mà "Sculpt (Dodge & Burn)" bên tab Portrait dùng. Một hệ khối duy nhất; thêm
    núm hình học ở đây là dựng hệ thứ hai rồi để hai hệ cãi nhau trên cùng khuôn mặt.

    THANH NÀY TỰ LÀM SÁNG, KHÔNG CHỜ SLIDER BÊN PORTRAIT (sửa 02/08). Bản khai đợt 2 định
    nghĩa nó là "kênh MÀU cộng vào phần dodge của Sculpt" — nghĩa là Sculpt bên Portrait để
    0 thì nó KHÔNG CÓ GÌ ĐỂ NHUỘM và thanh câm hoàn toàn. Đó đúng hình dạng "thanh trượt câm
    không báo lỗi" mà repo này sợ nhất, chỉ khác là nó câm CÓ ĐIỀU KIỆN nên còn khó ngờ hơn.
    Nay `amount` mang cả hai vế: nâng L* theo `makeup_sculpt_hl_gain` VÀ kéo a*/b* về màu đã
    chọn theo `makeup_sculpt_tint`. Bật cả hai thanh (Portrait Sculpt + cái này) thì hai lớp
    cộng nhau đúng như hai lượt đánh khối chồng lên nhau ngoài đời, và trần cứng
    `makeup_sculpt_max_l` chặn phần của tab Makeup không cho vượt khỏi ngưỡng "thấy được vẽ".
    """

    amount: float = 0.0
    #: BGR 0..1 — "Champagne" (#F2E2C8), swatch đầu bảng bắt sáng của UI.
    color: list[float] = field(default_factory=lambda: [200 / 255, 226 / 255, 242 / 255])


@dataclass
class ContourParams:
    """
    Contour — the TINTED BURN of Sculpt (one shared region system). Algorithm: `makeup._sculpt_color`.

    KHÔNG liên quan `retouch/contour.py` (module đo KHUNG MẶT từ ảnh); tên trùng chữ
    "contour" theo nghĩa mỹ phẩm. Cùng hợp đồng với `HighlightParams`, chỉ đổi dấu: vùng là
    của Sculpt (viền hàm hai bên + hai dải dọc cánh mũi), `amount` vừa HẠ L* theo
    `makeup_sculpt_ct_gain` vừa kéo a*/b* về sắc bóng đã chọn.

    VÌ SAO BÓNG PHẢI CÓ SẮC RIÊNG chứ không chỉ tối đi: bóng thật trên da người ngả LẠNH
    (ánh trời/softbox tán vào phần khuất), còn bóng vẽ bằng cách hạ độ sáng thuần thì giữ
    nguyên sắc da và đọc ra là "ảnh bị dìm", không phải "mặt có khối".
    """

    amount: float = 0.0
    #: BGR 0..1 — "Nâu lạnh" (#8A7566), swatch đầu bảng tạo khối của UI.
    color: list[float] = field(default_factory=lambda: [102 / 255, 117 / 255, 138 / 255])


@dataclass
class MascaraParams:
    """
    Mascara — ĐẬM/DÀY hàng mi THẬT trên matte EyelashNet (xem `retouch/mascara.py`).

    FOUR amplitudes, ONE colour. Upper lashes are split L/R (cheeks and eyes are split
    left/right with a sync lock — the lock lives in the UI, the engine sees two numbers). Lower
    lashes are L/R too but DEFAULT to 0 — Boss decided "build it, ship it off": heavy lower
    mascara is a deliberate look, not a default for studio portraits.

    Tên trường khớp TỪNG CHỮ với bảng `P` trong `MakeupPanel.tsx` và `ParamPath` trong
    `app/src/lib/types.ts` — bài học from_dict-nuốt-khoá đã trả giá 31/07 (xem MakeupParams).
    """

    amount_l: float = 0.0     # mi TRÊN, mắt trái ảnh   (0..100)
    amount_r: float = 0.0     # mi TRÊN, mắt phải ảnh
    lower_l: float = 0.0      # mi DƯỚI — MẶC ĐỊNH 0, "làm luôn, tắt sẵn"
    lower_r: float = 0.0
    #: BGR 0..1 — "Đen mềm" (#1A1614), swatch đầu bảng mi của UI. KHÔNG dùng #000000: mi đen
    #: tuyệt đối là mảng dán, mi thật đen ngả nâu và vẫn còn chuyển sáng dọc sợi. Viết dạng
    #: n/255 để `bgrToHex` bên UI round-trip đúng hex swatch (bài học ở `LipsParams.color`).
    color: list[float] = field(default_factory=lambda: [20 / 255, 22 / 255, 26 / 255])


@dataclass
class HairParams:
    """
    Hair colour — dyes the WHOLE head one colour, KEEPING STRANDS.

    Only two fields, by design: "dye everything one colour"; two-tone highlights are later work.
    The Lab blend keeps L* like lipstick, so strands, rim light and shadows survive — changing L*
    too would turn the hair into a pasted colour patch, the exact failure makeup.py exists to avoid.

    ONE set for the whole head, no L/R split: hair belongs to the "shared" group with lips and brows.

    RÀNG BUỘC VỊ TRÍ ĐÃ ĐO (01/08) — đọc trước khi nối: mask tóc chỉ có 27,9–64,9% khối lượng
    nằm trong hộp cắt mặt của stage makeup (8 ảnh demo @900px, `fs_crop_pad` = 0.55 IPD). Nhuộm
    trong hộp đó là để lại một CẠNH CHỮ NHẬT giữa mái tóc. Vì thế đường engine của nhóm này là
    `makeup.apply_hair()` — chạy trên KHUNG ĐẦY ĐỦ, ngoài vòng lặp mặt, cùng chỗ nhánh tóc bay
    của `strayhair`. Xem chú thích hàm đó để biết cả bốn số đo.
    """

    amount: float = 0.0
    #: BGR 0..1 — "Nâu hạt dẻ" (#6A4632), swatch đầu bảng nhuộm của UI. Viết dạng n/255 để
    #: `bgrToHex` bên UI round-trip đúng hex swatch (bài học ở `LipsParams.color`).
    color: list[float] = field(default_factory=lambda: [50 / 255, 70 / 255, 106 / 255])


@dataclass
class LensParams:
    """
    Contact lens — changes the IRIS colour, keeps the real iris texture + a light limbal ring.

    TWO amplitudes, ONE colour — same rule as `BlushParams` and `MascaraParams`: eyes are split
    left/right (the sync lock lives in the UI, the engine sees two numbers), while the colour is
    shared because nobody wears two lens colours on one face in a studio portrait.

    `limbal` là ĐỘ ĐẬM của vành tối quanh mép mống mắt, không phải bề rộng: bề rộng suy từ bán
    kính mống mắt (do đó bất biến theo độ phân giải), còn thứ người dùng thật sự muốn chỉnh là
    "vành đó đậm tới đâu". Real lenses always have this ring — without it a recoloured iris
    looks like a pasted colour disc, the "sticker" failure.
    """

    amount_l: float = 0.0
    amount_r: float = 0.0
    #: BGR 0..1 — "Nâu hạt dẻ" (#6E4B32), swatch đầu bảng lens của UI.
    color: list[float] = field(default_factory=lambda: [50 / 255, 75 / 255, 110 / 255])
    #: 0..100 — độ đậm viền limbal. Mặc định 35: có mặt nhưng chưa thành vòng kẻ mắt.
    limbal: float = 35.0


@dataclass
class EyeshadowParams:
    """
    Phấn mắt — dải mí trên, đợt 4 (02/08). Thuật toán: `makeup._eyeshadow` + `makeup.lid_mask`.

    HAI biên độ, MỘT màu — cùng lệ với `BlushParams`, `MascaraParams`, `LensParams` (spec
    D.16 tách mắt trái/phải, nút khoá đồng bộ sống ở UI nên engine chỉ thấy hai con số).

    KHÔNG CÓ NÚM HÌNH HỌC, và đó là quyết định chứ không phải thiếu sót: dải mí là thứ DUY
    NHẤT trong tab này không có vùng sẵn trong `masks.REGION_NAMES`, nên nó được SUY RA từ
    landmark mắt và chân mày của chính khuôn mặt đó (xem `makeup.lid_mask`). Bề cao dải, độ
    vuốt đuôi và độ mềm biên là ba núm ENGINE (`makeup_lid_reach` / `_wing` / `_feather`) —
    chúng phải đúng cho MỌI khuôn mặt chứ không phải để người dùng dò lại trên từng ảnh, y
    như `HighlightParams` cố ý không mang núm hình học.

    HAI CỬA CẤM, cả hai nhân vào SAU khi làm mềm biên (đúng bài học "trừ răng sau feather"
    của son): không một hạt phấn nào được rơi vào LÒNG TRẮNG MẮT, và không một hạt nào được
    leo lên CHÂN MÀY. Cả hai lỗi đều thuộc loại người xem nhận ra trước khi gọi được tên.

    Phép trộn là PHÉP NHÂN thuần (`da × màu`) chứ không phải phép đè: phấn mắt là bột, nó
    vừa nhuộm vừa làm trầm nếp mí — và vì nhân, nếp mí, hàng mi và bóng hốc mắt đi qua
    nguyên vẹn theo tỉ lệ. Màu càng tối thì càng trầm, màu champagne thì gần như chỉ nhuộm:
    đó là hành vi của bột thật, không phải một tham số phải khai thêm.
    """

    amount_l: float = 0.0
    amount_r: float = 0.0
    #: BGR 0..1 — "Nâu tây" (#9A6E5A), sắc nền trung tính của mọi bảng phấn mắt studio.
    #: Viết dạng n/255 để `bgrToHex` bên UI round-trip đúng hex swatch (bài học ở
    #: `LipsParams.color`).
    color: list[float] = field(default_factory=lambda: [90 / 255, 110 / 255, 154 / 255])

    reduce_l: float = 0.0
    reduce_r: float = 0.0


@dataclass
class EyelinerParams:
    """
    Kẻ mắt MÍ TRÊN — nhóm THỨ MƯỜI. Thuật toán:
    `makeup._eyeliner` + `makeup.liner_mask`.

    WHY THIS GROUP EXISTS: Boss's original makeup decisions call for UPPER-lid eyeliner (the
    reference repo lines the lower lid, which reads as fake dark circles), and the old debt list
    claimed "a basic version is running" while no code drew eyeliner at all. This group closes
    that gap in the Makeup promise.

    HAI biên độ, MỘT màu, MỘT đuôi — cùng lệ mắt trái/phải tách riêng của `EyeshadowParams`
    (nút khoá đồng bộ sống ở UI). `wing` là ĐỘ DÀI đuôi mắt 0..100, mặc định 0 = nét kẻ dừng
    đúng khoé ngoài: đuôi là một LOOK (cat-eye), không phải mặc định của ảnh studio, y như mi
    dưới của mascara «làm luôn, tắt sẵn». Bề dày nét, độ vuốt từ khoé trong ra khoé ngoài và độ
    mềm biên là núm ENGINE (`makeup_liner_*`) — chúng phải đúng cho mọi khuôn mặt, cùng lý do
    `EyeshadowParams` không mang núm hình học.

    CHỈ MÍ TRÊN, và đó là quyết định trong spec chứ không phải thiếu: kẻ mí dưới trên ảnh chân
    dung đọc ra là quầng thâm.
    """

    amount_l: float = 0.0
    amount_r: float = 0.0
    #: BGR 0..1 — "Đen mềm" (#1A1614), CÙNG swatch mặc định với mascara: kẻ mắt đen tuyệt đối là
    #: một nét dán. Viết dạng n/255 để `bgrToHex` bên UI round-trip đúng hex swatch.
    color: list[float] = field(default_factory=lambda: [20 / 255, 22 / 255, 26 / 255])
    #: Độ dài ĐUÔI mắt 0..100. 0 = không đuôi. 100 = đuôi dài `makeup_liner_wing` IPD.
    wing: float = 0.0


@dataclass
class TeethParams:
    """
    Làm trắng răng TỰ NHIÊN — nhóm THỨ MƯỜI MỘT (MK-02, 18/09). Thuật toán: `makeup._teeth` +
    `makeup.teeth_mask`.

    VÌ SAO NẰM TRONG MAKEUP MÀ KHÔNG Ở PORTRAIT: yêu cầu là «chỉ răng của NGƯỜI ĐƯỢC CHỌN đổi», mà
    tham số Portrait không có per-face. `MakeupGroups` thì có sẵn: khai một trường ở đây là nó tự
    có mặt ở bộ phẳng lẫn `FaceMakeup`, `makeup.for_face` chọn, pipeline đã truyền `index`.

    HAI thanh ĐƠN CỰC 0..100, cả hai mặc định 0 (= không đổi một bit):
      · `whiten`   giảm Ố VÀNG — chỉ co b* (và một chút a*) về phía trung tính, CÓ SÀN b* > 0 nên
                   răng không bao giờ ngả xanh/xám; L* không đổi nên khối răng, kẽ răng còn nguyên.
      · `brighten` nâng SÁNG — cộng L* có lăn-tắt ở vùng đã sáng (đốm bắt sáng không cháy), trần
                   là núm engine `makeup_teeth_l_max`.
    Trần biên độ và ngưỡng tin cậy của mặt nạ là núm ENGINE (`makeup_teeth_*`) — chúng phải đúng
    cho mọi khuôn mặt, cùng lý do `EyeshadowParams` không mang núm hình học. Niềng răng, thay
    răng, «nụ cười mới» KHÔNG thuộc nhóm này (audit MK-02).
    """

    whiten: float = 0.0
    brighten: float = 0.0


@dataclass
class EyeParams:
    """
    MẮT — nhóm THỨ MƯỜI HAI (MK-03). Hai công cụ P1, mỗi cái MỘT
    THANH MỖI BÊN. Thuật toán: `makeup._eye_enhance` + `makeup.sclera_mask`/`eye_open_mask`.

    VÌ SAO PER-EYE CHỨ KHÔNG PHẢI MỘT THANH CHUNG (the tool is «Brightness L/R»): hai mắt
    trong một tấm ảnh hiếm khi cùng độ sáng — một bên ăn đèn chính, bên kia nằm trong bóng mũi —
    nên một thanh chung là hoặc thiếu ở bên tối hoặc quá tay ở bên sáng.

      · `white_l/_r`   LÀM SÁNG LÒNG TRẮNG — co chroma (ố vàng/ngả đỏ) + nâng L* RẤT nhẹ, chỉ
                       trong `sclera_mask` (đã trừ mống, mi, bờ mi, cục lệ). Spec gốc tự cảnh
                       báo «Dễ quá tay → giới hạn biên độ chặt», nên trần là núm ENGINE
                       (`makeup_eye_white_chroma`, `makeup_eye_white_l`) chứ không phải thanh.
      · `bright_l/_r`  ĐỘ SÁNG MẮT — cộng L* trên CẢ khe mắt (lòng trắng ∪ mống), trần
                       `makeup_eye_bright_l`. Ăn cả mống là chủ ý: nâng riêng lòng trắng thì
                       mống thành một đĩa tối nằm giữa, ai cũng nhận ra.

    22/09: thêm khử mắt đỏ, tăng chi tiết mống sẵn có (KHÔNG sinh lại bằng AI), và sáu kiểu
    catchlight. Tất cả cường độ mới mặc định 0, giữ nguyên ảnh công thức cũ.
    """

    white_l: float = 0.0
    white_r: float = 0.0
    bright_l: float = 0.0
    bright_r: float = 0.0
    red_eye_l: float = 0.0
    red_eye_r: float = 0.0
    iris_detail_l: float = 0.0
    iris_detail_r: float = 0.0
    catchlight_l: float = 0.0
    catchlight_r: float = 0.0
    catchlight_style: str = "round"


@dataclass
class MakeupGroups:
    """
    MƯỜI HAI NHÓM makeup + công tắc — phần được LẶP LẠI CHO TỪNG KHUÔN MẶT. (Con số này ĐÃ TRÔI
    hai lần — 9 → 10 `eyeliner` → 11 `teeth` → 12 `eye`; nó là số trường của chính lớp này, đếm
    lại ngay dưới đây thay vì tin câu chữ.)

    Lớp này tồn tại vì quyết định G2 của Đại ca (01/08): **mỗi mặt một bộ makeup riêng**. Nếu
    để tám nhóm nằm thẳng trong `MakeupParams` thì bản per-face phải CHÉP TAY lại cả tám tên
    trường sang một lớp thứ hai — và ngày thêm nhóm thứ chín, ai đó sẽ khai ở một lớp mà quên
    lớp kia. Đó đúng là hình dạng của lỗi đã trả giá 31/07 (xem `MakeupParams`), chỉ khác chỗ
    xảy ra. Kế thừa thì một chỗ khai, hai chỗ nhận. Nhóm thứ chín (`eyeshadow`, 02/08) là
    bằng chứng: nó được khai ĐÚNG MỘT LẦN ở đây và tự có mặt trong cả bộ phẳng lẫn bộ per-face.

    THỨ TỰ TRƯỜNG LÀ MỘT PHẦN CỦA HỢP ĐỒNG: `enabled` đứng đầu, rồi tám nhóm theo đúng thứ tự
    cũ, nhóm mới CHÈN THÊM VÀO CUỐI. Nhờ vậy preset ghi ra từ bản mới đọc từ trên xuống vẫn
    GIỐNG HỆT preset cũ ở chín khoá đầu — người mở file JSON bằng mắt không thấy có gì xáo
    trộn, và `git diff` giữa hai bản chỉ hiện phần THÊM.

    `enabled` at face level means "skip makeup for this face only" — the natural extension of
    the group toggle (at the root it turns off the whole stage). Two switch levels; turning off
    either gives a clean face.
    """

    enabled: bool = True
    lips: LipsParams = field(default_factory=LipsParams)
    blush: BlushParams = field(default_factory=BlushParams)
    brow: BrowParams = field(default_factory=BrowParams)
    highlight: HighlightParams = field(default_factory=HighlightParams)
    contour: ContourParams = field(default_factory=ContourParams)
    mascara: MascaraParams = field(default_factory=MascaraParams)
    hair: HairParams = field(default_factory=HairParams)
    lens: LensParams = field(default_factory=LensParams)
    #: Nhóm THỨ CHÍN, thêm 02/08 — CUỐI danh sách để preset cũ đọc từ trên xuống không xáo trộn.
    eyeshadow: EyeshadowParams = field(default_factory=EyeshadowParams)
    #: Nhóm THỨ MƯỜI, thêm 05/09 — cùng luật «chèn vào cuối». Preset cũ không có khoá này ⇒
    #: `from_dict` điền mặc định ⇒ amount 0 ⇒ không đổi một bit (gate `test_makeup_eyeliner`).
    eyeliner: EyelinerParams = field(default_factory=EyelinerParams)
    #: Nhóm THỨ MƯỜI MỘT, thêm 18/09 (MK-02) — cùng luật «chèn vào cuối»; preset cũ không có khoá
    #: này ⇒ mặc định 0/0 ⇒ không đổi một bit (gate `test_makeup_teeth`).
    teeth: TeethParams = field(default_factory=TeethParams)
    #: Nhóm THỨ MƯỜI HAI, thêm 18/09 (MK-03) — cùng luật «chèn vào cuối»; preset cũ không có khoá
    #: này ⇒ mặc định bốn số 0 ⇒ không đổi một bit (gate `test_makeup_eye`).
    eye: EyeParams = field(default_factory=EyeParams)


@dataclass
class FaceMakeup(MakeupGroups):
    """
    Bộ makeup RIÊNG của một khuôn mặt (quyết định G2, 01/08).

    `index` là thứ tự khuôn mặt trong `landmarks.detect()` — danh sách đã SẮP THEO IPD GIẢM
    DẦN, tức mặt 0 luôn là mặt to nhất khung. Chọn khoá này chứ không phải một toạ độ vì nó là
    thứ DUY NHẤT ổn định qua mọi khổ ảnh: preview 900px, duyệt 1600px và bản xuất 44MP đều dò
    một lần rồi thu phóng (xem `Face.scaled`), nên thứ hạng IPD không đổi, còn toạ độ pixel thì
    đổi ở từng khổ. Ảnh có bao nhiêu mặt là chuyện của ẢNH, không phải của preset — nên một
    `index` trỏ ra ngoài danh sách (preset chép từ ảnh 3 người sang ảnh 1 người) chỉ đơn giản
    không khớp mặt nào và bị bỏ qua, không phải một lỗi.

    Một entry ở đây là bộ ĐẦY ĐỦ, không phải bản vá đè lên bộ gốc: UI tạo nó bằng cách CHÉP bộ
    "mọi mặt" tại thời điểm Đại ca bắt đầu tinh chỉnh riêng. Vì sao chép chứ không phải đè từng
    khoá — `from_dict` không phân biệt được "khoá vắng mặt" với "khoá bằng mặc định", nên một
    bản vá thưa sẽ mất chính những chỗ người dùng cố tình đặt về 0.
    """

    index: int = 0


@dataclass
class MakeupParams(MakeupGroups):
    """
    Makeup — one child dataclass PER FEATURE: `lips`, `blush`, `brow`, `highlight`, `contour`,
    `mascara`, `hair`, `lens`, `eyeshadow`, and `faces` — a separate set per face. (`blush`,
    `brow`, `highlight` and `contour` once had params, UI and presets while the engine drew not a
    single pixel for them; every group now has an algorithm.)

    Chín nhóm nằm ở lớp cha `MakeupGroups`; ở đây chỉ còn `faces`.

    CÁI GIÁ CỦA VIỆC QUÊN KHAI MỘT NHÓM (đã trả, 31/07/2026): UI đợt 2 ghi đủ
    `makeup.blush.*`, `makeup.brow.*`, `makeup.highlight.*`, `makeup.contour.*` từ 10:52
    trong khi lớp này mới có `enabled` + `lips` — `from_dict` BỎ IM LẶNG mọi khoá lạ, nên
    năm thanh trượt CÂM mà không một dòng log nào. Tên trường phải khớp TỪNG CHỮ với
    bảng `P` trong `MakeupPanel.tsx` và `ParamPath` trong `app/src/lib/types.ts`.

    ĐƯỜNG ĐỌC PRESET CŨ KHÔNG ĐƯỢC VỠ (ràng buộc G2): preset lưu trước 01/08 không có khoá
    `faces`, nên nó về `[]` và tám nhóm phẳng áp cho MỌI mặt — ĐÚNG hành vi cũ, từng bit. Đó
    không phải lời hứa suông: `tests/test_makeup_perface.py` nạp một preset đợt 2 thật rồi so
    ảnh ra với ảnh của bản chưa có per-face bằng `max|Δ|`.
    """

    #: A SEPARATE set per face. Empty = every face uses the flat groups above (by default makeup
    #: applies to every face). An entry for face i = face i uses that entry INSTEAD of the flat set.
    #: Trùng `index` thì entry ĐẦU TIÊN thắng — xem `makeup.for_face`, và đó là quy tắc phải
    #: có: một danh sách JSON do tay người sửa hoàn toàn có thể trùng khoá, và "bản sau đè bản
    #: trước" thì thứ tự đọc file lại thành một quyết định thầm lặng.
    faces: list[FaceMakeup] = field(default_factory=list)


@dataclass
class DesignParams:
    """
    Lớp DESIGN của TỪNG ẢNH — công tắc, không phải nội dung.

    Nội dung (chữ, logo, hình, watermark) sống ở phía app dưới dạng `DesignDoc` và đi tới
    engine dưới dạng MỘT tấm PNG RGBA đã dựng sẵn ở đúng khổ file — engine không dựng lại gì
    cả (xem đầu `retouch/design.py` để biết vì sao: hai bộ vẽ luôn trôi khỏi nhau). Nên ở
    đây chỉ có hai con số, và cả hai đều là "có dán không, dán đậm bao nhiêu".

    WHY IT IS IN THE PRESET and not only in the batch `settings`: `enabled` is the PER-PHOTO
    "with/without design" comparison switch — same rule as `MakeupParams.enabled` — while the
    «Kèm design» switch in the Export dialog is the switch for the WHOLE BATCH and lives in
    `settings["design"]`. Two different levels; turning off either gives a clean image; see
    `design.wanted()` for all three gates.

    BẤT BIẾN: `enabled=False` HOẶC `amount=0` ⇒ ảnh xuất TRÙNG BIT với bản chưa từng có
    design. Không phải "gần giống" — `design.over()` trả thẳng mảng gốc khi amount ≤ 0 và
    `design.wanted()` chặn trước cả lượt đọc đĩa. Có phép thử sha256 canh giữ điều này ở
    `tests/test_design_export.py`.

    Mặc định `enabled=True` + không có `photo["design"]` ⇒ trạng thái không-làm-gì, giữ bất
    biến "preset rỗng không đổi một pixel nào".
    """

    enabled: bool = True
    amount: float = 100.0     # unipolar 0..100 — độ mờ chung của cả lớp


# --------------------------------------------------------------------------------------
# Di trú preset cũ
# --------------------------------------------------------------------------------------

#: Khoá CŨ → các khoá MỚI nhận cùng giá trị. Chỉ áp khi khoá mới VẮNG MẶT trong preset: preset
#: lưu từ bản mới đã có `_l`/`_r` thật, không được để khoá cũ đè lên. PHẢI có: `_build` duyệt
#: `fields(cls)` và BỎ IM LẶNG mọi khoá không khớp, nên thiếu bảng này thì mọi preset cũ mở lên
#: MẤT TRẮNG chỉnh sửa Eye Distance, không một dòng cảnh báo — ảnh ra y hệt ảnh gốc ở vùng mắt
#: và người dùng chỉ biết khi so hai bản bằng mắt.
#:
#: Rải THẲNG một giá trị sang cả hai nửa là đúng ảnh cũ chứ không phải xấp xỉ: thanh chung khai
#: `mirror_pair=True` nên mỗi nửa vốn đã nhận trọn `max_disp` (đo ở +100: nửa `l` 0.02800, nửa
#: `r` 0.03500 — trùng khít với hai thanh tách). Nếu về sau có khoá nào tách theo lối CHIA ĐÔI
#: biên độ thì nó KHÔNG thuộc bảng này; phải viết hàm riêng, đừng nhét vào đây.
_LEGACY_SPLIT: dict[str, dict[str, tuple[str, ...]]] = {
    "reshape": {"eye_distance": ("eye_distance_l", "eye_distance_r")},
}


def _split_legacy_keys(data: Any) -> Any:
    """
    Bản SAO của `data` với mọi khoá cũ trong `_LEGACY_SPLIT` đã rải sang khoá mới.

    KHÔNG SỬA DICT CỦA NGƯỜI GỌI, và đó không phải chuyện phong cách: `pipeline.render_file`
    gọi `from_dict(photo.get("params"))` rồi CÒN DÙNG LẠI chính `photo` ở dưới (outName, design).
    Mutate tại chỗ là preset "tự lớn lên" mỗi lần nạp — không triệu chứng cho tới lúc ai đó diff
    hai file preset và thấy khoá mọc thêm mà không ai gõ.

    Kiểm TỪNG KHOÁ MỚI chứ không kiểm cả cụm: preset viết tay hoàn toàn có thể chỉ khai
    `eye_distance_l`, và khi đó nửa `_r` vẫn phải nhận giá trị cũ thay vì rơi về 0.

    Khoá cũ được GIỮ LẠI trong bản sao — `_build` bỏ qua khoá lạ nên nó vô hại, và giữ thì đọc
    file preset bằng mắt vẫn thấy được nó từng là thanh gì.
    """
    if not isinstance(data, dict):
        return data
    out = data
    for group, table in _LEGACY_SPLIT.items():
        raw = data.get(group)
        if not isinstance(raw, dict):
            continue
        patch = {
            new: raw[old]
            for old, news in table.items() if old in raw
            for new in news if new not in raw
        }
        if not patch:
            continue
        if out is data:
            out = dict(data)
        out[group] = {**raw, **patch}
    return out


@dataclass
class RetouchParams:
    """Gốc của cây tham số. Đây là thứ được lưu ra file preset."""

    color: ColorParams = field(default_factory=ColorParams)
    levels: LevelsParams = field(default_factory=LevelsParams)
    curve: CurveParams = field(default_factory=CurveParams)
    hsl: HSLParams = field(default_factory=HSLParams)
    selective: SelectiveColorParams = field(default_factory=SelectiveColorParams)
    grading: ColorGradingParams = field(default_factory=ColorGradingParams)
    calibration: CalibrationParams = field(default_factory=CalibrationParams)
    #: Đen trắng (HM-RT-05). Cạnh các nhóm màu vì nó sống ở tab Màu, nhưng CHẠY muộn — sau phông, trước
    #: làm nét (`pipeline._hoan_thien_muon`); đoạn chân dung không đọc nó (`DOAN_PORTRAIT.doc`).
    bw: BwParams = field(default_factory=BwParams)
    sharpen: SharpenParams = field(default_factory=SharpenParams)
    noise: NoiseParams = field(default_factory=NoiseParams)
    vignette: VignetteParams = field(default_factory=VignetteParams)
    crop: CropParams = field(default_factory=CropParams)
    tone: SkinToneParams = field(default_factory=SkinToneParams)
    #: Phục hồi chi tiết bằng mạng (04/09). ĐỨNG TRƯỚC `blemish`/`skin` trong cây vì nó chạy
    #: trước chúng trong `pipeline._portrait` — thứ tự trường ở đây là thứ tự người đọc preset gặp.
    restore: RestoreParams = field(default_factory=RestoreParams)
    blemish: BlemishParams = field(default_factory=BlemishParams)
    wrinkle: WrinkleParams = field(default_factory=WrinkleParams)
    skin: SkinParams = field(default_factory=SkinParams)
    #: Phục hồi tóc (`hairrestore.py`, 05/09). Sau `skin` vì chạy sau vòng lặp mặt, trước nhuộm
    #: tóc — cùng chỗ với `makeup.apply_hair` trong `pipeline._portrait`.
    hair_restore: HairRestoreParams = field(default_factory=HairRestoreParams)
    #: Ánh sáng 3D (`relight.py`). CẠNH `skin`, không nằm trong nó: nó không phải một phép trên
    #: da mà là một phép trên KHỐI của cả chủ thể. Mọi trường mặc định 0 ⇒ preset lưu từ bản cũ
    #: (không có khoá `light`) đọc lên là «tắt», và đường render của nó không đổi một bit.
    light: LightParams = field(default_factory=LightParams)
    reshape: ReshapeParams = field(default_factory=ReshapeParams)
    #: Nét vá (Spot Healing · Healing Brush · Patch). CẠNH `blemish`, không nằm trong nó: đó là
    #: bộ dò khuyết điểm TỰ ĐỘNG, còn đây là việc người dùng làm bằng tay.
    heal: HealParams = field(default_factory=HealParams)
    #: Nét nắn tay. CẠNH `reshape`, không nằm trong nó — xem `LiquifyParams`.
    liquify: LiquifyParams = field(default_factory=LiquifyParams)
    #: Cọ tô thêm/bớt hiệu ứng CỤC BỘ (P0 đợt 9) — model mask CHUNG, mọi nhóm một danh sách
    #: phẳng, tên nhóm nằm trong từng nét. Xem `localmask.py`.
    local: LocalParams = field(default_factory=LocalParams)
    background: BackgroundParams = field(default_factory=BackgroundParams)
    makeup: MakeupParams = field(default_factory=MakeupParams)
    #: Đặt CUỐI cây có chủ ý: design là bước cuối cùng của cả đường render, ghép SAU mọi
    #: filter và TRÊN khung đã cắt (A.4). Thứ tự trường ở đây là thứ tự người đọc preset gặp.
    design: DesignParams = field(default_factory=DesignParams)

    # Nhóm chủ thể: female | male | child | elderly_female | elderly_male
    # Chỉ dùng để nạp preset mặc định. KHÔNG có model xử lý riêng cho từng nhóm —
    # đây là "AI nhẹ" mà Evoto dùng, và là lý do 25 slider của họ chạy realtime.
    subject: str = "female"

    # Blend cuối cùng với ảnh gốc. Không bao giờ nên để 100.
    master_amount: float = 100.0

    #: PHIÊN BẢN NGỮ NGHĨA XỬ LÝ của công thức (CORE-01b, 19/09) — xem `PIPELINE_VERSION_*` ngay dưới
    #: lớp này. Đứng CUỐI cây có chủ ý: nó không phải một thanh trượt mà là «công thức này được dựng
    #: theo luật chuỗi nào», và `khoa_doan` duyệt `fields()` theo thứ tự — trường mới ở cuối là mọi
    #: thành phần khoá cũ giữ nguyên chỉ số.
    #:
    #: MẶC ĐỊNH LÀ BẢN CŨ, và đó là toàn bộ lời hứa: một preset / phiên / sidecar lưu trước khi có
    #: trường này đọc lên (`from_dict` điền khoá thiếu bằng mặc định) là THỨ TỰ 1.9 TỪNG BIT. Engine
    #: không bao giờ tự đóng dấu bản mới — chỉ app đóng dấu, và chỉ lên công thức MỚI TINH
    #: (`app/src/lib/types.ts` · `TEMPLATE`) hoặc khi người dùng CHỦ ĐỘNG nâng cấp.
    pipeline_version: int = 1

    # ------------------------------------------------------------------ preset I/O

    def to_json(self, indent: int = 2) -> str:
        return json.dumps(asdict(self), indent=indent, ensure_ascii=False)

    def save(self, path: str | Path) -> None:
        Path(path).write_text(self.to_json(), encoding="utf-8")

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "RetouchParams":
        """
        Nạp preset, BỎ QUA khoá lạ và tự điền khoá thiếu.

        Preset lưu từ bản cũ phải mở được ở bản mới, và ngược lại. Một app chỉnh ảnh
        làm hỏng preset của người dùng sau mỗi lần cập nhật là app không dùng được.

        `_split_legacy_keys` chạy TRƯỚC `_build` và đó là bắt buộc: `_build` là hàm tổng quát
        của cả cây, nó chỉ biết `fields(cls)` nên mọi khoá đã đổi tên đều rơi xuống đất im lặng
        ở đó. Cửa di trú phải nằm NGOÀI nó, đúng một chỗ, để `_build` không mọc bảng đặc biệt.

        `pipeline_version` được CHUẨN HOÁ ở đây (một cửa): JSON của app gửi số, file sửa tay có thể
        gửi `2.0`/`"2"`/rác. Rác ⇒ BẢN CŨ — chiều an toàn, vì bản cũ là thứ pixel người dùng đã thấy.
        """
        p = _build(cls, _split_legacy_keys(data))
        if isinstance(p, RetouchParams):
            p.pipeline_version = pipeline_version_of(p)
        return p

    @classmethod
    def load(cls, path: str | Path) -> "RetouchParams":
        return cls.from_dict(json.loads(Path(path).read_text(encoding="utf-8")))

    def is_identity(self) -> bool:
        """True nếu preset không đổi gì — pipeline sẽ trả thẳng ảnh gốc.

        `pipeline_version` KHÔNG tính: nó chọn THỨ TỰ các bước, mà một công thức không có bước nào
        thì hai thứ tự cho cùng một ảnh gốc."""
        a = asdict(self)
        b = asdict(RetouchParams())
        a.pop("pipeline_version", None)
        b.pop("pipeline_version", None)
        return json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)


# --------------------------------------------------------------------------------------
# Phiên bản ngữ nghĩa xử lý — LUẬT CHUỖI mà một công thức được dựng theo (CORE-01b, 19/09)
# --------------------------------------------------------------------------------------
#
# VÌ SAO LÀ DỮ LIỆU CHỨ KHÔNG PHẢI CÔNG TẮC TIẾN TRÌNH: trước 19/09 thứ tự «vá cụm mụn lớn trước
# màu» nằm sau biến môi trường `RETOUCH_VA_MUN_TRUOC_MAU` — một hằng của TIẾN TRÌNH. Bật nó là mọi
# công thức cũ đã lưu (phiên, preset, lô xuất lại) âm thầm ra pixel khác lần xuất trước (đo trên
# demo_train_19: max 32,19/255, TB 0,024/255); tắt nó là không công thức mới nào nhận được ~1 s mỗi
# cú chốt màu. Hai đòi hỏi ấy chỉ cùng đúng được khi CÂU TRẢ LỜI NẰM TRONG CÔNG THỨC: công thức cũ
# mang bản 1, công thức mới mang bản 2, và engine đọc đúng một chỗ.
#
# Hệ quả kèm theo cho ô đệm — và nó miễn phí: `khoa_doan` (pipeline) cho mọi trường gốc KHÔNG khai
# vào khoá TRỌN VẸN, nên hai công thức chỉ khác phiên bản có hai khoá khác nhau ở MỌI ô đệm khung
# (GeomCache · PortraitCache · hai ô da · sổ kẹp). Không ai phải nhớ thêm nó vào đâu.
#
# THÊM MỘT PHIÊN BẢN MỚI (bản 3…): thêm hằng, dạy `pipeline._portrait` rẽ theo nó, nâng
# `PIPELINE_VERSION_CURRENT` ở CẢ HAI đầu (đây + `app/src/lib/types.ts`), và KHÔNG BAO GIỜ đổi ý
# nghĩa của một số đã phát hành — công thức của khách đang mang con số ấy.

#: Thứ tự bản 1.9: nhánh LaMa cụm mụn lớn nằm trong `blemish.remove` (SAU màu), và đường xuất dựng
#: `MaskCache` tại chỗ từ mảnh cắt ĐÃ QUA màu/khử nhiễu/phục hồi. Mọi dữ liệu thiếu trường ⇒ bản này.
PIPELINE_VERSION_LEGACY = 1
#: Thứ tự CORE-01b: trạm LaMa vá cụm lớn chạy TRƯỚC màu, và cả preview lẫn xuất dò đốm/mask trên
#: ảnh NGUỒN (một nguồn dò) — xem khối «VÁ CỤM MỤN LỚN» trong `pipeline._portrait`. CÙNG bản này (19/09,
#: trước khi bản 2 rời cây làn): đuôi LaMa của giảm nếp đọc ramp ĐÚNG CHỖ và không dựng lớp LaMa khi mọi
#: thanh nếp (trừ mắt) ≤ 50 — xem `wrinkle.reduce(lama_dung_cho=…)` và `wrinkle.lama_co_tac_dung`.
PIPELINE_VERSION_VA_MUN_TRUOC_MAU = 2
#: Bản 3 (19/09 chiều, audit 2.0 mục B) = bản 2 + PHỤC HỒI CHI TIẾT (Restore) chạy TRƯỚC màu, trên ảnh nguồn đã
#: vá tay + vá cụm mụn. Lý do là PHỤ THUỘC THẬT, không phải thứ tự cho đẹp: đo engine ấm 19/09 (ảnh 8192×5464,
#: khổ 1800), kéo một thanh màu khi Restore bật tốn 1 438–1 510 ms/khung, trong đó bước restore 1 231 ms — mạng
#: chạy LẠI mỗi nấc vì đầu vào của nó là ảnh SAU màu. Đổi đầu vào sang ảnh trước màu thì ô suy luận theo nội
#: dung (`face_restore._INFER_CACHE`) trúng ở mọi nấc màu: không có suy luận nào được dùng lại khi đầu vào đã đổi,
#: vì đầu vào KHÔNG đổi. Đổi nhìn thấy được (mạng thấy ảnh chưa chỉnh màu; màu phủ lên mặt đã phục hồi) nên nó là
#: một BẢN mới, không phải sửa lặng bản 2. Xem khối «PHỤC HỒI CHI TIẾT: TRƯỚC MÀU» trong `pipeline._portrait`.
PIPELINE_VERSION_PHUC_HOI_TRUOC_MAU = 3
#: Bản 4 (19/09 tối, feedback PRO-NEXT §4 B2) = bản 3 + LỚP LaMa CỦA GIẢM NẾP (rãnh sâu, thanh > 50) dựng và ĐẮP TRƯỚC
#: màu, trên ảnh nguồn đã vá tay + vá cụm mụn + phục hồi. Lý do là PHỤ THUỘC THẬT: bản cài 2.1, công thức nếp nặng
#: (rãnh cười 75 · trán 20 · mắt 25) chốt màu 1 622–1 657 ms — ô cụm Q của `wrinkle.reduce` băm nội dung SAU màu nên mỗi
#: nấc màu dựng lại lớp LaMa (~1,2 s suy luận). Bản 4 cho trạm nếp (`wrinkle.va_nep_truoc_mau`) đọc ảnh TRƯỚC màu —
#: không đổi theo thanh màu — nên ô trạm trúng ở mọi nấc; bước giảm nếp SAU màu còn đúng phần tần-số (`lama=False`).
#: Đổi nhìn thấy được ở vùng rãnh vá (màu phủ lên da đã vá thay vì mạng vá trên ảnh đã chỉnh màu; phần tần-số chạy
#: trên ảnh đã vá) ⇒ một BẢN mới, không sửa lặng bản 3. Công thức mọi thanh nếp (trừ mắt) ≤ 50 ra TRÙNG BIT bản 3
#: (cả hai đều không có lớp LaMa — `wrinkle.lama_co_tac_dung`). Xem khối «VÁ NẾP SÂU: TRƯỚC MÀU» trong `_portrait`.
PIPELINE_VERSION_NEP_TRUOC_MAU = 4
# Recipe v5 keeps Face Size silhouette delivery but limits its background support to 0.45 IPD.
# Existing v1–v4 retain their original fields until explicit user upgrade.
PIPELINE_VERSION_FACE_SIZE_LOCAL = 5
#: Bản mà APP đóng dấu lên công thức mới tinh; engine giữ bản trong công thức đã lưu.
# Recipe v6 uses one canonical head-pose integration route at preview/export sizes.
# Existing v1–v5 keep their original native-count route until explicit upgrade.
PIPELINE_VERSION_HEADPOSE_CANONICAL = 6
#: Bản 7 (26/09, TAY-A20 — `WS-RETOUCH-ANH.md` §4.4) = bản 6 + hai đổi nhìn thấy được, cả hai gate `>= 7` qua
#: `giai_ma_sau.che_do_giai_ma` (khác rỗng ⟺ công thức ≥ 7 — một cửa cho phiên/xuất/ô ủ/ống hút):
#:   · ảnh > 4 mặt: dò rộng, SẮP theo IPD rồi mới cắt trần 4 — `landmarks.detect(sap_truoc_cat=True)`;
#:   · RAW không cháy vùng sáng + nguồn TIFF/PNG 16-bit giữ float — `giai_ma_sau` (HM-RT-33 · HM-KT-28).
#:   · «Đa tầng» ở mức cực giữ chân tóc — `cbdl.smooth(bao_ve_chan_toc=…)` gate `>= 7` ngay trong `pipeline`.
#: KHÔNG gồm Vibrance nhận da Lab: so sánh tập trung (`tests/so_sanh_vibrance_lab.py`) TRƯỢT luật K3 — màu ấm
#: ngoài da lên ít hơn thước cũ (ΔC* 3,28 so với 5,60 trên 20 ảnh demo) ⇒ giữ tắt, chờ quyết định. «Bảo vệ da &
#: đỏ» vẫn mặc định 0, đường cong mặc định vẫn «Chuẩn» — không đổi nên không gate. Không nén gamut / hạt phim.
PIPELINE_VERSION_MAT_LON_RAW_SAU = 7
#: Recipe 8 = recipe 7 + FOUR visible changes (`docs/WS-RETOUCH-ANH.md` §4.5). Two geometry changes, gated `>= 8`
#: through the flags of `reshape.warp(tail_subject=…)` (both warp call sites in pipeline · `bench/corpus/metrics.field_of`):
#:   · reshape (every slider that goes through the field tail — contour, forehead, jaw, cheekbones, temples, chin,
#:     nose, mouth, eyes…; NOT Face Size recipe 5, NOT Head Pose, NOT Eyeball Size): the diffusion tail fades to 0
#:     at 0.45 IPD outside the SUBJECT EDGE (skin + hair by segmentation) instead of spreading to 1.90 IPD whatever
#:     the backdrop — `reshape._tail_subject_fence`. Hair, hands and the background strip next to the edge move as
#:     in recipe 7; backdrop/clothes far from the subject stay still (recipe 7 moved up to 6.5 %IPD on background
#:     0.45–0.7 IPD from the hair edge).
#:   · the two eye-opening groups (Eye Size/Height/Width/Tilt… — `eyes_l/eyes_r`) deliver EXACTLY the declared spec
#:     amplitude, flag `reshape.warp(eye_exact=…)`: the rim sits in the weight plateau (`anatomy.field(rim_plateau)`)
#:     + a fine MLS grid window around the eye opening (`reshape._eye_fine_field`). Recipe 7 delivered 82–98 % (Size)
#:     / 83–99 % (Height), different per side ⇒ L/R mismatch; 11 studio photos: symmetry residual Size 5.49 → 1.06,
#:     Height 5.04 → 2.38; +100 amplitude reaches the declared level (Size 2.41 → 2.83 %IPD).
#: Apart from those two geometry changes (and the two hair changes below): identical to recipe 7 except the coarse-grid
#: interpolation rim near the edge.
#: Also recipe 8, two hair changes, gated `>= 8` in `pipeline` (recipe 7 already shipped in an installer ⇒ recipe 7 is
#: never changed silently):
#:   · forehead flyaway hair bridges small gaps + the patch covers the whole strand body — `analyzer.analyze(noi_khe=…)`
#:     → `strayhair.detect` (`FH_NOI_KHE`); the baby-hair head is also wrinkle reduction's `hair=`, so it follows;
#:   · «Đa tầng» (multi-layer) at the extreme: the hairline-keeping corridor goes deeper by `cbdl._NOI_HANH_LANG` —
#:     `cbdl.smooth(hanh_lang_sau=…)`.
#: Decode mode as in recipe 7 (`giai_ma_sau` gate `>= 7`) ⇒ recipes 7 and 8 share a session; recipe-8 analysis uses its own
#: memo key.
PIPELINE_VERSION_BAN_8 = 8
PIPELINE_VERSION_CURRENT = PIPELINE_VERSION_BAN_8
#: Mọi bản engine này hiểu. Số lớn hơn (công thức từ một bản app MỚI hơn engine) rơi về bản mới nhất
#: engine biết — xem `pipeline_version_of`.
PIPELINE_VERSIONS = (PIPELINE_VERSION_LEGACY, PIPELINE_VERSION_VA_MUN_TRUOC_MAU,
                     PIPELINE_VERSION_PHUC_HOI_TRUOC_MAU, PIPELINE_VERSION_NEP_TRUOC_MAU,
                     PIPELINE_VERSION_FACE_SIZE_LOCAL, PIPELINE_VERSION_HEADPOSE_CANONICAL,
                     PIPELINE_VERSION_MAT_LON_RAW_SAU, PIPELINE_VERSION_BAN_8)


def pipeline_version_of(params: Any) -> int:
    """Phiên bản xử lý ĐÃ CHUẨN HOÁ của một công thức — cửa đọc DUY NHẤT của cả engine.

    Thiếu trường / `bool` / không ép được sang số / < 1 ⇒ `PIPELINE_VERSION_LEGACY`. Lớn hơn bản mới
    nhất engine biết ⇒ bản mới nhất (một công thức từ app mới hơn vẫn dựng được, theo luật gần nó
    nhất, thay vì rơi về bản cũ và dời pixel theo chiều ngược lại)."""
    raw = getattr(params, "pipeline_version", PIPELINE_VERSION_LEGACY)
    if isinstance(raw, bool):
        return PIPELINE_VERSION_LEGACY
    try:
        v = int(float(raw))
    except (TypeError, ValueError, OverflowError):
        return PIPELINE_VERSION_LEGACY
    if v < PIPELINE_VERSION_LEGACY:
        return PIPELINE_VERSION_LEGACY
    return min(v, PIPELINE_VERSIONS[-1])


def _item_dataclass(typ: Any) -> type | None:
    """
    Lớp phần tử nếu `typ` là `list[MộtDataclass]`, ngược lại None.

    VÌ SAO PHẢI CÓ HÀM NÀY (01/08, cùng lúc thêm `MakeupParams.faces`): `_build` cũ chỉ hỏi
    `is_dataclass(typ)`, mà `list[FaceMakeup]` KHÔNG phải dataclass — nên nó rơi vào nhánh
    "gán thẳng" và `params.makeup.faces` trở thành một danh sách **dict thô**. Triệu chứng
    lại y hệt lỗi đã ghi ngay dưới đây: không nổ lúc nạp, chỉ nổ tận trong module xử lý dưới
    dạng `'dict' object has no attribute 'lips'` — hoặc tệ hơn, `getattr(fm, "index", -1)`
    trả −1 IM LẶNG và cả tính năng per-face không khớp mặt nào mà không một dòng log.

    Chỉ nhận đúng `list[X]` với X là dataclass. `list[float]` (mọi trường `color`, `spots`,
    `curve`) và `list[str]` đi qua không đổi một bit — chúng phải giữ nguyên đường cũ.
    """
    if get_origin(typ) is not list:
        return None
    args = get_args(typ)
    return args[0] if len(args) == 1 and is_dataclass(args[0]) else None


@lru_cache(maxsize=128)
def _build_fields(cls: type) -> tuple:
    """Immutable schema metadata, not user values. Avoid resolving annotations every drag tick."""
    hints = get_type_hints(cls)
    return tuple((f.name, hints.get(f.name), _item_dataclass(hints.get(f.name)))
                 for f in fields(cls))


def _build(cls: type, data: Any) -> Any:
    """
    Dựng lại cây dataclass từ dict lồng nhau.

    PHẢI DÙNG `get_type_hints`, KHÔNG dùng `f.type`. File này có `from __future__ import
    annotations`, nên `f.type` là một CHUỖI ("ColorParams") chứ không phải lớp — và
    `is_dataclass("ColorParams")` luôn False. Bản đầu của hàm này mắc đúng lỗi đó: nó nhận
    preset vào rồi trả về `RetouchParams` mà các nhóm con vẫn là dict thô, và lỗi chỉ nổ ra
    tận trong module xử lý dưới dạng `'dict' object has no attribute 'blemish_amount'`.

    Khoá lạ bị BỎ QUA và khoá thiếu được điền mặc định — preset lưu từ bản cũ phải mở được ở
    bản mới, và ngược lại.
    """
    if not is_dataclass(cls) or not isinstance(data, dict):
        return data
    kwargs: dict[str, Any] = {}
    for name, typ, item in _build_fields(cls):
        if name not in data:
            continue
        raw = data[name]
        if item is not None:
            # Phần tử KHÔNG phải dict (JSON bị sửa tay, hay một danh sách số lọt vào) thì bỏ
            # hẳn phần tử đó thay vì dựng một object rỗng: một entry per-face rỗng sẽ khớp
            # `index = 0` và lặng lẽ CƯỚP bộ makeup của khuôn mặt chính.
            kwargs[name] = [_build(item, x) for x in (raw or []) if isinstance(x, dict)]
        elif is_dataclass(typ):
            kwargs[name] = _build(typ, raw)
        else:
            kwargs[name] = raw
    return cls(**kwargs)


# --------------------------------------------------------------------------------------
# Preset mặc định theo nhóm chủ thể
# --------------------------------------------------------------------------------------
#
# Đây là toàn bộ phần "AI" trong việc tự động chỉnh: một classifier nhỏ đoán nhóm,
# rồi nạp một trong các bộ số dưới đây. Không có model xử lý ảnh riêng cho từng nhóm.
#
# Nguyên tắc đặt số:
#   · Trẻ em      — gần như không làm mịn. Da trẻ vốn đã mịn; can thiệp là thành nhựa.
#   · Nam         — giữ texture mạnh hơn nữ. Da nam nhám hơn và đó là điều bình thường.
#   · Người lớn tuổi — giảm nếp nhăn nhưng KHÔNG xoá. Xoá hết nếp nhăn của người 70
#                    tuổi là biến họ thành người khác, không phải retouch.
#
# GHÌM NHÓM WRINKLE THEO THANG LỰC MỚI (08/08/2026, sau retune Chiến dịch W). Chiến dịch W đổi
# chuỗi lực thanh trượt của wrinkle.py: amount = norm(s)**0.62 (trước: tuyến tính),
# wrinkle_max_reduce 0.80→0.95, cộng nở vùng B1 + chuẩn hoá soft0 + cong soft 0.5 + gamma
# dò — CÙNG một giá trị slider nay ăn mạnh hơn hẳn. Preset dưới đây được quy đổi HAI TẦNG
# để giữ đúng lực hiệu dụng cũ (đo att trên bộ chuẩn Henry-Winkler, lệch ≤0.05 từng vùng):
#
#   Tầng 1 — thang vô hướng (image-independent, chỉ đường cong amount + trần max_reduce):
#       k_cũ(s) = (s/100)·0.80  =  k_mới(s') = (s'/100)**0.62·0.95
#         ⇒ s' = 100·((0.80/0.95)·s/100)**(1/0.62)
#       (5→0.6  10→1.8  20→5.7  30→10.9  40→17.3  50→24.8  100→75.8)
#   Tầng 2 — hệ số phân bố γ per-slider: chuẩn hoá soft0/B1/cong soft đổi PHÂN BỐ không
#       gian nên không nằm trong công thức; phần lực chúng cộng thêm được ĐO trên
#       Henry-Winkler (harness đo riêng lúc retune 08/08; tầng 1 thuần còn lệch att
#       +0.07..+0.11 trên mask vùng) và khử bằng γ nhân vào k:
#         s' = 100·((0.80/0.95)·γ·s/100)**(1/0.62)
#       γ: forehead 0.197 · eye_wrinkles 0.711 · nasal 0.827 · smile_line 0.470 ·
#          cheek 0.272 · marionette 0.530 · perioral 0.615 · eleven_lines/neck 1.0
#          (hai vùng cuối không đo được trên Henry — giữ tầng 1 thuần).
#
# Làm tròn, kẹp 0..100, và giá trị cũ >0 thì kẹp dưới 1 (slider phải SỐNG để auto-gain
# còn co giãn được; 0 là tắt hẳn). Bảng γ phải khớp _GAMMA_PHANBO trong auto.py. Sửa
# _CONG_AMOUNT/max_reduce hoặc chuỗi soft0 lần nữa thì đo lại và quy đổi lại bảng này.

SUBJECT_PRESETS: dict[str, dict[str, dict[str, float]]] = {
    "female": {
        "blemish": {"blemish_amount": 55, "reduce_shine": 30, "dark_circles": 35, "eye_bags": 25},
        # Quy đổi thang lực mới (xem khối chú thích trên): forehead 20→1, eye_wrinkles 25→5,
        # smile_line_l 25→2, smile_line_r 25→2.
        "wrinkle": {"forehead": 1, "eye_wrinkles": 5, "smile_line_l": 2, "smile_line_r": 2},
        "skin": {"freq_sep": 45, "even": 40, "sculpt": 25, "skin_softening": 20},
        "tone": {"unify_face": 40, "radiance": 15},
    },
    "male": {
        "blemish": {"blemish_amount": 45, "reduce_shine": 35, "dark_circles": 25, "eye_bags": 20},
        # Quy đổi thang lực mới: cả bốn 12→1 (kẹp dưới 1 — thang mới ăn rất mạnh ở mức thấp).
        "wrinkle": {"forehead": 1, "eye_wrinkles": 1, "smile_line_l": 1, "smile_line_r": 1},
        # freq_sep thấp hơn hẳn và high_frequency cao hơn: giữ texture.
        "skin": {"freq_sep": 28, "high_frequency": 20, "even": 30, "sculpt": 15},
        "tone": {"unify_face": 30},
    },
    "child": {
        "blemish": {"blemish_amount": 30, "reduce_shine": 20},
        "wrinkle": {},
        "skin": {"freq_sep": 12, "even": 20, "sculpt": 0},
        "tone": {"unify_face": 20, "radiance": 10},
    },
    "elderly_female": {
        "blemish": {"blemish_amount": 40, "reduce_shine": 25, "dark_circles": 30, "eye_bags": 30},
        # Quy đổi thang lực mới (bộ ĐÃ KIỂM att trên Henry-Winkler, lệch ≤0.043 mask vùng):
        # forehead 40→1, eleven_lines 35→14, eye_wrinkles 40→10, nasal 30→8,
        # smile_line_l/r 40→5, cheek 30→1, marionette 35→5, perioral 30→5, neck 30→11.
        "wrinkle": {
            "forehead": 1, "eleven_lines": 14, "eye_wrinkles": 10, "nasal": 8,
            "smile_line_l": 5, "smile_line_r": 5, "cheek": 1, "marionette": 5,
            "perioral": 5, "neck": 11,
        },
        "skin": {"freq_sep": 40, "even": 45, "sculpt": 20, "skin_softening": 25},
        "tone": {"unify_face": 45, "radiance": 20},
    },
    "elderly_male": {
        "blemish": {"blemish_amount": 35, "reduce_shine": 30, "dark_circles": 25, "eye_bags": 25},
        # Quy đổi thang lực mới: forehead 25→1, eleven_lines 22→7, eye_wrinkles 25→5,
        # nasal 20→4, smile_line_l/r 25→2, cheek 20→1, marionette 22→2, perioral 20→3,
        # neck 20→6.
        "wrinkle": {
            "forehead": 1, "eleven_lines": 7, "eye_wrinkles": 5, "nasal": 4,
            "smile_line_l": 2, "smile_line_r": 2, "cheek": 1, "marionette": 2,
            "perioral": 3, "neck": 6,
        },
        "skin": {"freq_sep": 25, "high_frequency": 20, "even": 35, "sculpt": 12},
        "tone": {"unify_face": 35},
    },
}


def preset_for(subject: str) -> RetouchParams:
    """Bộ tham số khởi điểm cho một nhóm chủ thể. Người dùng chỉnh tiếp từ đây."""
    p = RetouchParams()
    p.subject = subject
    for group_name, values in SUBJECT_PRESETS.get(subject, {}).items():
        group = getattr(p, group_name)
        for key, value in values.items():
            setattr(group, key, float(value))
    return p
