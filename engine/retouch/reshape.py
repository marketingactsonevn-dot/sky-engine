"""
Bóp mặt — Moving Least Squares, biến thể rigid (Schaefer 2006).

=================================================================================================
BỐN ĐIỀU QUYẾT ĐỊNH "TINH TẾ" HAY "LỘ LIỄU"
=================================================================================================

1. MỘT DISPLACEMENT MAP DUY NHẤT, RESAMPLE ĐÚNG MỘT LẦN.
   Đây là khác biệt lớn nhất giữa app chuyên nghiệp và app tiêu dùng. Mọi slider cộng dồn vào
   CÙNG một trường dịch chuyển, rồi ảnh mới được lấy mẫu một lần. App nghiệp dư warp lại ảnh
   sau mỗi slider — kéo mười cái là ảnh qua mười lần nội suy bicubic và nhũn hết chi tiết.

2. ĐIỂM NEO Ở BIÊN ẢNH VÀ TRÊN NỀN.
   Thiếu chúng thì bóp hàm sẽ kéo cong hậu cảnh. Trên nền studio trơn thì không ai thấy, nhưng
   ảnh có khung cửa, gạch, chân phông là lộ ngay lập tức. Neo phải dày ĐỦ: một hàng neo thưa
   vẫn để trường dịch chuyển "rò" qua giữa hai neo.

3. BIÊN ĐỘ CHẶN THEO TỈ LỆ GIẢI PHẪU.
   Slider chạy 0..100 nhưng 100 chỉ tương ứng dịch 3-6% khoảng cách hai đồng tử. CapCut cho
   kéo tới 20-30% và đó là lý do kết quả của nó nhìn ra ngay. Xem `SLIDERS`.

4. MẶT NẠ BẢO VỆ MỐNG MẮT VÀ RĂNG.
   Phóng to mắt mà mống mắt to theo là ra mắt búp bê. Đây là dấu hiệu lộ liễu nhất, kể cả
   người không biết gì về retouch cũng thấy "sai sai" mà không chỉ ra được tại sao.

=================================================================================================
VÌ SAO MLS CHỨ KHÔNG PHẢI LƯỚI TAM GIÁC
=================================================================================================
Lưới tam giác (Delaunay + affine từng tam giác) nhanh hơn nhưng để lại NẾP GÃY ở cạnh tam giác —
biến dạng liên tục nhưng đạo hàm thì không. Trên da người, nếp gãy đó hiện thành một vệt thẳng
mờ mà mắt bắt được ngay dù không gọi tên được.

MLS cho trường dịch chuyển trơn ở mọi bậc. Biến thể RIGID (không phải affine hay similarity)
bảo toàn hình dạng cục bộ: một vùng da bị dịch sẽ xoay và tịnh tiến chứ không bị kéo giãn hay
xén nghiêng.
"""

from __future__ import annotations

import cv2
import numpy as np

import dataclasses
import hashlib
import os
import platform
import sys
import threading
import weakref
from collections.abc import MutableMapping

from . import anatomy, core, liquify, protect
from .core import px
from .landmarks import Face
from .liquify import LiquifyParams
from .masks import FaceFrame, MaskCache
from .params import ReshapeParams
from .tuning import EngineTuning

# =================================================================================================
# ĐỊNH NGHĨA SLIDER
#
#   center  (u, v)  tâm vùng ảnh hưởng, trong KHÔNG GIAN MẶT CHUẨN
#   radius          bán kính ảnh hưởng, đơn vị IPD
#   dir     (u, v)  hướng dịch khi slider DƯƠNG; sẽ được chuẩn hoá
#   amp             biên độ tại slider = 100, đơn vị IPD
#
# `dir = None` nghĩa là dịch theo PHÁP TUYẾN của đường viền mặt (vào trong khi slider âm) —
# dùng cho mọi slider gọt viền, vì hướng "vào trong" ở góc hàm khác hẳn hướng "vào trong" ở
# thái dương.
#
# WARP KHÔNG ĐỌC BẢNG NÀY: điểm điều khiển và hướng dời là của `anatomy.SPEC` (`anatomy.build`).
# Ai còn đọc: `protect.slider_amplitude` (`amp`, nhân 2 khi có `mirror`) và `slider_center`
# (`center` — lớp overlay/bench). `radius`/`dir` là hồ sơ thiết kế của đường điểm-điều-khiển cũ
# (lấy thưa `oval[::3]`/`pts[::12]`), đã xoá.
#
# `amp` ở đây (3–8 % IPD) KHÔNG còn là biên độ ảnh ra: warp dời theo `anatomy.SPEC[…].max_disp` ở
# ±100 — viền mặt 7–14 % IPD, ngũ quan phần lớn 1,2–5,5 % (riêng `brow_height` 10 %), thanh xoay
# 3–8°; `test_anatomy_bat_bien.py` (e) ghim. Biên độ CỐ Ý nhỏ là trần THẨM MỸ, không phải giới hạn
# kỹ thuật (app tiêu dùng cho kéo tới 20–30 % IPD và biến dạng lộ liễu):
# `docs/BAY-RETOUCH.md` §D.
# =================================================================================================

SLIDERS: dict[str, dict] = {
    # --- Face Shape: gọt viền, dịch theo pháp tuyến ---
    "face_l":       {"center": ( 0.95,  0.35), "radius": 0.70, "dir": None, "amp": 0.05},
    "face_r":       {"center": (-0.95,  0.35), "radius": 0.70, "dir": None, "amp": 0.05},
    "temple_l":     {"center": ( 0.95, -0.45), "radius": 0.45, "dir": None, "amp": 0.04},
    "temple_r":     {"center": (-0.95, -0.45), "radius": 0.45, "dir": None, "amp": 0.04},
    "cheekbone_l":  {"center": ( 1.00,  0.15), "radius": 0.42, "dir": None, "amp": 0.05},
    "cheekbone_r":  {"center": (-1.00,  0.15), "radius": 0.42, "dir": None, "amp": 0.05},
    "jaw_l":        {"center": ( 0.85,  1.00), "radius": 0.50, "dir": None, "amp": 0.06},
    "jaw_r":        {"center": (-0.85,  1.00), "radius": 0.50, "dir": None, "amp": 0.06},
    "v_shape_l":    {"center": ( 0.55,  1.35), "radius": 0.55, "dir": None, "amp": 0.06},
    "v_shape_r":    {"center": (-0.55,  1.35), "radius": 0.55, "dir": None, "amp": 0.06},
    "face_width_l": {"center": ( 1.00,  0.45), "radius": 0.80, "dir": (-1, 0), "amp": 0.05},
    "face_width_r": {"center": (-1.00,  0.45), "radius": 0.80, "dir": ( 1, 0), "amp": 0.05},

    # --- cằm ---
    "chin_taper":   {"center": ( 0.00,  1.62), "radius": 0.38, "dir": None, "amp": 0.04},
    "chin_length":  {"center": ( 0.00,  1.62), "radius": 0.42, "dir": (0,  1), "amp": 0.05},
    "chin_shape_l": {"center": ( 0.28,  1.55), "radius": 0.32, "dir": None, "amp": 0.03},
    "chin_shape_r": {"center": (-0.28,  1.55), "radius": 0.32, "dir": None, "amp": 0.03},
    "jaw_length":   {"center": ( 0.00,  1.35), "radius": 0.75, "dir": (0,  1), "amp": 0.05},
    # `double_chin` KÉO LÊN đường viền dưới cằm. Chỉ warp là chưa đủ — bóng đổ dưới cằm vẫn
    # còn; pipeline kết hợp thêm một lượt dodge, xem ghi chú ở cuối file.
    "double_chin":  {"center": ( 0.00,  1.95), "radius": 0.60, "dir": (0, -1), "amp": 0.05},

    # --- Face Ratio (tam đình) ---
    "forehead_height":   {"center": (0, -0.95), "radius": 0.85, "dir": (0, -1), "amp": 0.08},
    "midface_length":    {"center": (0,  0.35), "radius": 0.70, "dir": (0,  1), "amp": 0.06},
    "lower_face_length": {"center": (0,  1.15), "radius": 0.75, "dir": (0,  1), "amp": 0.06},

    # --- Eyes: vòng mống mắt là line handle bảo toàn hình, xem `_curve_definitions` ---
    "eye_size_l":   {"center": ( 0.50, -0.02), "radius": 0.34, "dir": None,     "amp": 0.05},
    "eye_size_r":   {"center": (-0.50, -0.02), "radius": 0.34, "dir": None,     "amp": 0.05},
    "eye_height_l": {"center": ( 0.50, -0.02), "radius": 0.30, "dir": (0, -1),  "amp": 0.04},
    "eye_height_r": {"center": (-0.50, -0.02), "radius": 0.30, "dir": (0, -1),  "amp": 0.04},
    "eye_width_l":  {"center": ( 0.50, -0.02), "radius": 0.32, "dir": ( 1, 0),  "amp": 0.04},
    "eye_width_r":  {"center": (-0.50, -0.02), "radius": 0.32, "dir": (-1, 0),  "amp": 0.04},
    # TÁCH ĐÔI theo `anatomy.SPEC`. Bảng này KHÔNG được mang khoá mồ côi: `slider_center()` ném
    # `KeyError` với khoá lạ, và `protect.slider_amplitude()` đọc THẲNG `amp` ở đây — khoá vắng
    # mặt thì nó lui về `DEFAULT_DISP_IPD = 0.08`, tức feather bảo vệ rộng gấp đôi mức cần và
    # dìm chính thanh mới ngay tại vùng của nó.
    # BỎ `mirror` nên biên độ khai báo tụt 0.10 → 0.05 (`slider_amplitude` nhân 2 khi có cờ đó):
    # đúng hơn, vì mỗi khoá nay chỉ dời MỘT mắt — `anatomy` khai `max_disp` 0.035/bên, nên 0.05
    # vẫn rộng hơn trường thật, tức vẫn lệch về phía an toàn.
    # `dir` của hai khoá này là dấu của BẢN GỘP CŨ (DƯƠNG = hai mắt xích lại), NGƯỢC
    # `anatomy.SPEC["eye_distance_l"].direction` (dương = xa đường giữa). Không đường nào còn
    # đọc `dir` — xem đầu bảng — nên dấu ấy không đổi ảnh nào.
    "eye_distance_l": {"center": ( 0.50, -0.02), "radius": 0.34, "dir": (-1, 0), "amp": 0.05},
    "eye_distance_r": {"center": (-0.50, -0.02), "radius": 0.34, "dir": ( 1, 0), "amp": 0.05},

    # --- Eyebrows ---
    "brow_height_l": {"center": ( 0.52, -0.36), "radius": 0.34, "dir": (0, -1), "amp": 0.05},
    "brow_height_r": {"center": (-0.52, -0.36), "radius": 0.34, "dir": (0, -1), "amp": 0.05},

    # --- Nose ---
    "nose_width":        {"center": (0, 0.62), "radius": 0.26, "dir": None,    "amp": 0.04,
                          "mirror": True},
    "nose_bridge_width": {"center": (0, 0.25), "radius": 0.22, "dir": None,    "amp": 0.03,
                          "mirror": True},
    "nose_length":       {"center": (0, 0.62), "radius": 0.30, "dir": (0, 1),  "amp": 0.05},
    "nose_tip_size":     {"center": (0, 0.62), "radius": 0.18, "dir": None,    "amp": 0.03},
    "nose_tip_lift":     {"center": (0, 0.66), "radius": 0.20, "dir": (0, -1), "amp": 0.03},

    # --- Mouth ---
    "mouth_size":        {"center": (0, 0.98), "radius": 0.34, "dir": None,    "amp": 0.05},
    "mouth_width":       {"center": (0, 0.98), "radius": 0.36, "dir": None,    "amp": 0.04,
                          "mirror": True},
    "upper_lip":         {"center": (0, 0.90), "radius": 0.24, "dir": (0, -1), "amp": 0.03},
    "lower_lip":         {"center": (0, 1.06), "radius": 0.24, "dir": (0,  1), "amp": 0.03},
    "mouth_position":    {"center": (0, 0.98), "radius": 0.34, "dir": (0,  1), "amp": 0.04},
}

#: DẢI KẸP của thanh Bóp mặt — HỢP ĐỒNG ENGINE: preset cũ và lời gọi API có thể mang giá trị ngoài
#: dải UI, nên mọi cửa production chuẩn hoá qua `normalize_params()` trước khi dựng control. Kẹp
#: ÊM, không ném lỗi, và `normalization_diagnostics()` báo lại đúng giá trị đã bị kẹp (`warp` đưa
#: nó vào meta `reshape_normalized_values` của `/preview`, qua `LAST_GUARD`).
#:
#: TOÀN DẢI LÀ CHỐT CUỐI (23/09): trần THẨM MỸ 31/07 (face_l ±50, cheekbone ±75, eye_position ±60…)
#: bị ngắt từ 03/08 để chuẩn vùng rồi không bao giờ bật lại; con số cũ nằm ở git, không ở mã. Mọi
#: thanh ±100, trừ hai thanh MỘT chiều (`symmetrize`/`eye_symmetry` — 0 = giữ nguyên, kéo về bản
#: gương; mở xuống âm là nghịch đảo phép gương, thứ chưa ai định nghĩa).
#:
#: PHỦ MỌI TRƯỜNG của `ReshapeParams` (71 thanh `anatomy.SPEC` + 3 Head Pose), SINH từ dataclass
#: chứ không gõ tay (24/09, §A-8 «kẹp không được im lặng»): tới 24/09 bảng chỉ có 23 tên, 51 thanh
#: còn lại đi nguyên vào params rồi bị `np.clip(…, −100, 100)` IM LẶNG ở tầng hình học
#: (`anatomy.field`, điểm sinh, `headpose`). Dải ở đây TRÙNG từng con số với các kẹp ấy nên kẹp ở
#: cửa không đổi pixel nào — đo 24/09: cả 51 thanh ở ±150 trùng bit ±100 trên đường phiên, bộ
#: trùng-bit toàn chuỗi xanh; `test_anatomy_bat_bien.py` (h) ghim sự trùng. Nó chỉ làm kẹp được BÁO.
#: Các `np.clip` hình học giữ nguyên: chúng là rào của lời gọi không qua cửa này (lớp overlay điểm
#: điều khiển `pipeline._control_layer`, bench, test).
_MOT_CHIEU = ("symmetrize", "eye_symmetry")
_KEP: dict[str, tuple[float, float]] = {
    f.name: (0.0, 100.0) if f.name in _MOT_CHIEU else (-100.0, 100.0)
    for f in dataclasses.fields(ReshapeParams)
}


def safe_value(name: str, value: float) -> float:
    """Kẹp một giá trị reshape theo `_KEP`. Tên lạ ⇒ `KeyError` — bảng phủ mọi trường, nên một tên
    không có trong bảng là lỗi gõ ở người gọi, không phải một thanh được miễn kẹp."""
    lo, hi = _KEP[name]
    return float(np.clip(float(value), lo, hi))


def normalize_params(p: ReshapeParams) -> ReshapeParams:
    """Trả bản params mới đã qua `_KEP`, không sửa object đầu vào."""
    return dataclasses.replace(
        p,
        **{
            name: safe_value(name, getattr(p, name))
            for name in _KEP
        },
    )


def normalization_diagnostics(
    requested: ReshapeParams,
    effective: ReshapeParams,
) -> dict[str, dict[str, float]]:
    """Mô tả đúng những kẹp đã can thiệp để preview/API không kẹp âm thầm."""
    changed: dict[str, dict[str, float]] = {}
    for name, (lo, hi) in _KEP.items():
        before = float(getattr(requested, name))
        after = float(getattr(effective, name))
        if before != after:
            changed[name] = {
                "requested": before,
                "effective": after,
                "min": float(lo),
                "max": float(hi),
            }
    return changed


# =================================================================================================
# NEO TÂM VÀO LANDMARK THẬT
#
# `center` trong bảng trên là toạ độ CỨNG, và nó chỉ đúng với một tỉ lệ khuôn mặt ở một góc chụp.
# Đo trên bốn ảnh mẫu: bảng đặt `upper_lip` ở v=0.90 trong khi môi thật nằm ở v=1.19–1.28, tức là
# cao hơn môi 0.29 IPD — rơi đúng vào chân mũi. Người dùng kéo "upper lip" và thấy cánh mũi biến
# dạng, chính xác như vậy.
#
# Bảng vẫn giữ nguyên để đọc ra ý đồ và làm giá trị dự phòng khi thiếu landmark, nhưng tâm THẬT
# được đo lại từ khuôn mặt đang xử lý.
# =================================================================================================


def slider_center(face: Face, key: str) -> tuple[float, float]:
    """Tâm vùng ảnh hưởng của một slider, đo từ landmark của chính khuôn mặt này."""
    spec = SLIDERS.get(key)
    if spec is None:
        raise KeyError(f"Slider không tồn tại: {key!r}")
    fallback = spec["center"]
    try:
        f = FaceFrame(face)
    except Exception:
        return fallback

    side = "l" if key.endswith("_l") else "r" if key.endswith("_r") else None

    # --- miệng: neo vào MÔI thật ------------------------------------------------------------
    if key in ("mouth_size", "mouth_width", "mouth_position"):
        return (float(f.lips_c[0]), float((f.lips_top + f.lips_bottom) / 2))
    if key == "upper_lip":
        return (float(f.lips_c[0]), float(f.lips_top))
    if key == "lower_lip":
        return (float(f.lips_c[0]), float(f.lips_bottom))

    # --- mũi: neo vào MŨI thật ---------------------------------------------------------------
    if key in ("nose_width", "nose_length"):
        return (0.0, float(f.nose_bottom - (f.nose_bottom - f.nose[:, 1].min()) * 0.25))
    if key == "nose_bridge_width":
        return (0.0, float(f.nose[:, 1].min() + (f.nose_bottom - f.nose[:, 1].min()) * 0.30))
    if key in ("nose_tip_size", "nose_tip_lift"):
        return (0.0, float(f.nose_bottom - (f.nose_bottom - f.nose[:, 1].min()) * 0.12))

    # --- mắt và chân mày: neo vào từng bên riêng ---------------------------------------------
    if key.startswith("eye_") and side:
        c = f.eye_c(side)
        return (float(c[0]), float(c[1]))
    # `eye_distance` KHÔNG còn nhánh riêng ở đây. Sau khi tách thành `eye_distance_l/_r`, hai
    # khoá đó rơi vào đúng nhánh ngay trên và mỗi khoá lấy tâm CỦA CHÍNH MẮT MÌNH. Bản gộp cũ
    # buộc phải trả về `eye_c("l")` cho cả hai rồi lật u bằng cờ `mirror`, nên trên mặt quay
    # ngang tâm của mắt bên xa lệch khỏi mắt thật đúng bằng độ bất đối xứng của khuôn mặt —
    # tách khoá xoá luôn cái lệch đó, không phải chữa thêm dòng nào.
    if key.startswith("brow_height_") and side:
        b = f.brow[side]
        return (float(b[:, 0].mean()), float(b[:, 1].mean()))

    # --- cằm: giữa mép dưới môi và đáy viền mặt ----------------------------------------------
    if key in ("chin_taper", "chin_shape_l", "chin_shape_r", "chin_length"):
        v = f.lips_bottom + (f.oval_bottom - f.lips_bottom) * 0.78
        u = 0.0 if side is None else f.side(side) * f.lips_half_w * 0.55
        return (float(u), float(v))
    if key == "double_chin":
        return (0.0, float(f.oval_bottom + 0.10))
    if key == "jaw_length":
        return (0.0, float(f.lips_bottom + (f.oval_bottom - f.lips_bottom) * 0.45))

    # --- viền mặt: tâm phải nằm TRÊN viền thật, không ở một bán kính cố định ------------------
    # Đây là chỗ mặt quay ngang tạo khác biệt lớn nhất: viền bên xa co vào tới gần một nửa, và
    # một tâm cố định ±0.95 sẽ rơi ra ngoài mặt ở bên này và vào trong má ở bên kia.
    OUTLINE = {
        "temple":    -0.45, "cheekbone": 0.15, "face": 0.35,
        "face_width": 0.45, "jaw": 1.00, "v_shape": 1.35,
    }
    if side:
        stem = key[:-2]
        if stem in OUTLINE:
            v = float(np.clip(OUTLINE[stem], f.oval_top + 0.05, f.oval_bottom - 0.05))
            return (float(f.oval_u_at(v, side)), v)

    # --- tam đình: neo vào ba mốc thật của khuôn mặt ------------------------------------------
    if key == "forehead_height":
        return (0.0, float((f.oval_top + f.brow_top) / 2))
    if key == "midface_length":
        return (0.0, float((f.brow_top + f.nose_bottom) / 2))
    if key == "lower_face_length":
        return (0.0, float((f.nose_bottom + f.oval_bottom) / 2))

    return fallback


# =================================================================================================
# MLS rigid
# =================================================================================================

#: Pool dùng chung cho `mls_rigid`. Cấp module vì dựng pool tốn ~1ms và hàm này chạy mỗi lần kéo.
#: Chừa 2 nhân: một cho HTTP server, một cho phần còn lại của chuỗi vẫn đang chạy đơn luồng.
#: MỘT pool cho cả engine (định nghĩa ở `core`). Hai pool riêng thì tổng số luồng gấp đôi số
#: nhân và chúng tranh nhau — đúng thứ mà việc chia luồng định tránh.
_POOL = core.POOL

#: Sentinel "tự chia theo số luồng". Không dùng None để chữ ký hàm vẫn là int thuần.
_CHUNK_AUTO = -1


# =================================================================================================
# ĐƯỜNG GPU (MLX) CHO PHẦN GIẢI CỦA MLS — TUỲ CHỌN, TẮT MẶC ĐỊNH
# =================================================================================================
#
# BỐN CỔNG, THIẾU MỘT LÀ CPU:
#     ① cờ môi trường `RETOUCH_GPU=1`          (mặc định TẮT — không cờ thì không có gì đổi)
#     ② `mlx` nạp được                          (vắng mặt = lặng lẽ về CPU, KHÔNG ném)
#     ③ nền đúng: darwin + arm64                (mlx chỉ có wheel `macosx_15_0_arm64`)
#     ④ người gọi khai đang ở đường XEM TRƯỚC   (`gpu=True`; mặc định False = đường xuất)
#
# WHY IT IS WORTH IT (M1 Pro, 27 REAL solves captured from real renders):
#     solve n=157  CPU 8 threads 54.6–56.8 ms  →  MLX+compile 10.7 ms for the np→GPU→np round trip  (5.1×)
#     solve n=88   CPU           39.2 ms       →  MLX+compile  7.0 ms                                (5.6×)
# Only 295 KB crosses PCIe/unified memory — about 500× past the break-even point.
#
# VÌ SAO KHÔNG TRÙNG BIT, VÀ VÌ SAO VẪN NHẬN:
# GPU gộp tổng theo thứ tự khác và dùng FMA khác — không bao giờ trùng bit với NumPy. Đo trên
# 27 cú solve thật: max|Δ| = 9,8e-4 px trên lưới toạ độ ra, p99,9 = 4,9e-4 px. Lề dưới-thấy-được
# của engine là 0,05 px, tức thấp hơn lề 50 lần.
#
# HẬU QUẢ THẬT SỰ CỦA VIỆC PREVIEW ĐI GPU CÒN EXPORT Ở CPU (`do9_anh_lech.py`, ảnh cuối cùng,
# sau cả reshape 192² → INTER_CUBIC → `cv2.remap`): max|Δ| ≤ 0,092/255 và ≤ 0,04 % pixel đổi
# ĐÚNG 1 mức u8. Dưới hẳn mức mắt thấy — và CHỈ xảy ra khi cờ được bật bằng tay. Cờ tắt (mặc
# định) thì hai đường vẫn trùng bit như hôm nay, vì không dòng nào dưới đây được chạm tới.
#
# ĐƯỜNG XUẤT KHÔNG BAO GIỜ ĐI LỐI NÀY. Cổng ④ mặc định `False`, và chỗ duy nhất truyền `True`
# là `pipeline._portrait` khi `quality == "fast"` — xem chú thích ở đó.

#: Trạng thái nạp `mlx`: None = chưa thử · False = đã thử và KHÔNG dùng được · module = dùng được.
#:
#: `import mlx` PHẢI nằm trong try/except và thất bại phải LẶNG LẼ. Kho này có
#: `docs/BO-CAI-WINDOWS.md`: engine phải nạp được trên Windows/Intel,
#: nơi `mlx` không tồn tại. Ngay cả trên macOS wheel duy nhất là `macosx_15_0_arm64`, nên máy
#: macOS 13/14 cũng ném khi import. Một `import mlx` trần ở cấp module là app chết đứng ngay lúc
#: nạp `reshape` trên tất cả những máy đó — đổi một lỗi tốc độ lấy một lỗi chết máy.
_MLX = None

#: Hàm giải đã `mx.compile`, dựng LƯỜI (chỉ khi cổng ② mở, vì cần chính module `mx` để dựng).
_MLS_MLX_FN = None

#: Công tắc `mx.compile`. Để True vì đo được 17,1 → 11,6 ms ở n=157 (spike đo 16,3 → 10,7 trên
#: máy rảnh hơn); đặt False là đường MLX trần, dùng khi nghi ngờ chính bộ biên dịch — nó là thứ
#: duy nhất trong khối này KHÔNG chép thẳng từ spike ra.
GPU_COMPILE = True

#: Lời khai của lượt `mls_rigid` gần nhất — để test và khối `gpu` của `GET /health` nói được
#: đường nào vừa chạy (mặt cắt quan sát có thật từ 24/08, gate ở `test_health_gpu.py`).
#: Chỉ ghi, không ai đọc trong đường tính toán. `reason` là lý do RƠI VỀ CPU khi `used=False`.
GPU_LAST: dict = {"used": False, "reason": "chua-chay"}


def _gpu_nen_ok() -> bool:
    """
    Cổng ③ — nền có chạy nổi `mlx` không.

    KIỂM MỖI LẦN GỌI, cố ý không nhớ: đây là hai lời gọi rẻ (`platform.machine` đọc cache của
    chính module `platform`), và nhớ nó lại thì test không giả lập được máy Intel/Windows.
    """
    return sys.platform == "darwin" and platform.machine() == "arm64"


def gpu_yeu_cau() -> bool:
    """Cổng ① — cờ `RETOUCH_GPU`. Đọc môi trường MỖI LẦN: bật/tắt được giữa hai khung."""
    return os.environ.get("RETOUCH_GPU", "").strip().lower() in ("1", "true", "yes", "on")


def _mlx_core():
    """
    Cổng ② — trả module `mlx.core`, hoặc `None`. Thử ĐÚNG MỘT LẦN rồi nhớ kết quả.

    Nền sai thì trả `None` mà KHÔNG ghi nhớ, để `_gpu_nen_ok()` vẫn là cổng sống ở lượt sau.
    """
    global _MLX
    if not _gpu_nen_ok():
        return None
    if _MLX is None:
        try:
            import mlx.core as mx_
            # Ép về đúng thiết bị GPU. `mlx` chạy được cả trên CPU của nó — đúng kết quả nhưng
            # chậm hơn NumPy 8 luồng, tức là mua một lần chuyển mảng để nhận một cú lỗ vốn.
            if mx_.default_device().type != mx_.DeviceType.gpu:
                _MLX = False
            else:
                _MLX = mx_
        except Exception:
            _MLX = False
    return _MLX or None


def gpu_dang_dung(gpu: bool) -> bool:
    """
    BA cổng đầu gộp thành MỘT câu trả lời (cổng ④ chính là tham số `gpu`).

    Dùng cho CẢ lời gọi lẫn KHOÁ Ô NHỚ. Đó là điểm cốt tử: `_GROUP_GRID_MEMO`,
    `_GROUP_ONE_MEMO` và `_DISP_MEMO` đều khoá theo KHỔ ẢNH, và khổ xem trước thường khác khổ
    xuất — nhưng ảnh nguồn NHỎ hơn 1600 px thì hai khổ BẰNG NHAU, và lúc đó một trường tính
    trên GPU cho lượt xem trước sẽ được lượt xuất nhặt lại nguyên xi. Nhét câu trả lời này vào
    khoá thì bất biến trở thành: **mục mang nhãn `False` luôn là mục tính trên CPU**.

    Thứ tự đánh giá có chủ đích: cờ tắt (mặc định) thì `_mlx_core()` KHÔNG bị gọi, tức không
    máy nào phải trả tiền `import mlx` khi không dùng.
    """
    return bool(gpu) and gpu_yeu_cau() and _mlx_core() is not None


# =================================================================================================
# CỔNG THỨ HAI: GPU CHO CẢ ĐƯỜNG XUẤT — chỉ mở cho node TRÙNG BIT với chính bản CPU của nó
# =================================================================================================
#
# VÌ SAO PHẢI LÀ MỘT CỔNG RIÊNG, KHÔNG PHẢI NỚI CỔNG ④ CỦA `gpu_dang_dung`.
# Cổng ④ («chỉ đường xem trước») tồn tại vì Đích 1 và Đích 2 KHÔNG trùng bit với CPU: mls_rigid
# lệch 9,8e-4 px, đoạn Camera Raw lệch 0,737/255. Với hai đích đó, mở đường xuất là chấp nhận
# rằng file giao khách khác file của cờ-tắt — một quyết định phải có chữ ký, nên nó nằm sau
# `RETOUCH_GPU` và mặc định TẮT.
#
# A node behind the gate BELOW is in a completely different position: its GPU version and its CPU
# fallback give **THE SAME BITS** (measured, not assumed — see `masks._ellipse`). Then the three
# most dangerous questions of a GPU path answer themselves:
#     · preview vs export differ?        NO — both paths compute the same number.
#     · no mlx on the machine ⇒ another image? NO — the CPU gives exactly those bits.
#     · toggling the flag changes the sha? NO — so the GPU label need NOT be in the memo key (the
#       §K1 key rule only bites when two paths give two results; here they are one).
# What remains to guard is `_GPU_LOCK` (§K8) and RAM (§K10) — both measured, see `masks`.
#
# MẶC ĐỊNH **BẬT**, và đây là quyết định có số đỡ lưng: lợi đo được là 12,2× trên node
# `masks._ellipse` (2 495 → 205 ms cho 8 vùng ở hộp mặt 33 MP) với sai lệch ĐÚNG BẰNG KHÔNG so
# với đường CPU đi kèm. Một cờ mặc định tắt cho một đường trùng bit là một cờ không ai bật.
# Tắt bằng `RETOUCH_GPU_XUAT=0` (hoặc `no`/`off`/`false`) — dùng khi nghi chính mlx.

def gpu_xuat_yeu_cau() -> bool:
    """Cờ `RETOUCH_GPU_XUAT`. MẶC ĐỊNH BẬT — đọc môi trường mỗi lần, bật/tắt được giữa hai khung."""
    v = os.environ.get("RETOUCH_GPU_XUAT", "").strip().lower()
    return v not in ("0", "false", "no", "off")


def gpu_xuat_dang_dung() -> bool:
    """
    Cổng gộp cho node GPU TRÙNG BIT: cờ `RETOUCH_GPU_XUAT` + `mlx` nạp được + darwin/arm64.

    KHÔNG có cổng «đường nào»: đó chính là điểm khác biệt với `gpu_dang_dung`. Máy Windows/
    Intel/macOS cũ rơi về CPU LẶNG LẼ qua `_mlx_core()` (bất biến 3) — và vì trùng bit nên
    «rơi về CPU» ở đây không có nghĩa là «ra ảnh khác», chỉ có nghĩa là chậm hơn.
    """
    return gpu_xuat_yeu_cau() and _mlx_core() is not None


# =================================================================================================
# CỔNG THỨ BA: ĐÍCH 2 (đoạn Camera Raw) TRÊN MỌI ĐƯỜNG — MẶC ĐỊNH **TẮT**, và đây là lý do
# =================================================================================================
#
# SỐ ĐO 23/08/2026, khổ xuất 45 MP, preset NẶNG thật (không dehaze, không calibration ⇒ ĐỦ
# ĐIỀU KIỆN), đo TRONG một lượt xuất thật chứ không đo rời:
#     chuỗi màu  CPU 2 841 / 3 368 / 2 841 ms  →  GPU 1 323 / 1 314 / 1 328 ms   (2,15×)
#     RSS đỉnh cả lượt  10,92–11,03 GB (CPU)  →  10,67–10,83 GB (GPU)  — GPU tốn ÍT hơn
#     sai lệch  max|Δ| 0,716–0,737 /255  ·  0,0000 % pixel lệch quá 1 mức u8
# Lợi ~1,5 s/ảnh và là khoản HẰNG SỐ (không co theo diện tích mặt), RAM còn tốt lên.
#
# WHY IT STAYS OFF BY DEFAULT — one reason, and it is not speed:
# **this GPU path is NOT bit-identical to its own CPU path.** The issue is not 0.737/255 (below
# visibility and below the 1/255 rule), but that it breaks a premise the whole repo relies on:
# **same photo + same preset ⇒ same file, on every machine.** Turning it on by default lets an
# M-series Mac and a Windows PC deliver two different files to a client without either side
# knowing. `masks._ellipse` is on by default precisely because it does NOT have this property.
# Enabling it is a Boss decision, not a measurement decision (the rule and the file-level numbers
# are §K13 of `docs/BAY-RETOUCH.md`). The switch is wired and tested: one variable turns it on.
#
# BẬT: `RETOUCH_GPU_MAU=1`. Khi bật, nó mở cho CẢ preview NÉT lẫn EXPORT cùng lúc — cố ý:
# mở một đường mà không mở đường kia là tự tay tạo ra «duyệt một đằng nhận một nẻo». Khung
# NHÁP thì không (khung 600 px đã ~20 ms, vòng np→GPU→np có phí cố định — cùng lập luận đã
# ghi ở `pipeline._portrait`).

def gpu_mau_yeu_cau() -> bool:
    """Cờ `RETOUCH_GPU_MAU` — MẶC ĐỊNH TẮT. Xem khối chú thích ngay trên để biết vì sao."""
    return os.environ.get("RETOUCH_GPU_MAU", "").strip().lower() in ("1", "true", "yes", "on")


def gpu_mau_dang_dung() -> bool:
    """Cờ `RETOUCH_GPU_MAU` + `mlx` nạp được + darwin/arm64. Thiếu một là CPU, lặng lẽ."""
    return gpu_mau_yeu_cau() and _mlx_core() is not None


# =================================================================================================
# LỰA CHỌN ĐÃ LƯU CỦA BOSS → HAI CỜ TRÊN. KHÔNG ĐẺ CÔNG TẮC THỨ HAI.
# =================================================================================================
#
# VẤN ĐỀ THẬT (C07, đo lại 12/09): đường màu GPU nhanh **2,03×** ở khổ xem trước 1600 px
# (CPU med 109,35 ms → GPU 53,79 ms, `bench/do_mau_gpu.py`, đối chứng dương 42,97/255, lệch
# CPU↔GPU max 0,770/255) — mà bản cài KHÔNG có một đường nào bật nó: `lib.rs` chỉ đặt
# PYTHONUNBUFFERED + SKY_BUILD, và không màn hình nào ghi hai cờ ấy. Người dùng chở theo `mlx`
# trong gói cài mà chỉ đường XUẤT dùng tới.
#
# CÓ MẤY VẬT CÙNG MANG SỰ THẬT «CÓ DÙNG GPU CHO ĐOẠN MÀU KHÔNG»? — câu hỏi bắt buộc trước khi
# thêm bất cứ thứ gì (luật «lỗi tái phát = lỗi kiến trúc»). Trả lời phải là MỘT, và một ấy là
# `os.environ`: `gpu_yeu_cau()`/`gpu_mau_yeu_cau()` đọc môi trường MỖI LẦN GỌI, nên môi trường
# là thứ duy nhất quyết định ở lúc chạy. Núm `gpu_mau_xem_truoc` trong Trung tâm cấu hình KHÔNG
# phải một đường thứ hai: nó là chỗ NHỚ lựa chọn qua các lần khởi động, và nó chỉ nói chuyện
# với đường duy nhất ấy qua đúng một hàm — hàm dưới đây. Không mã nào khác được ghi hai biến
# môi trường này.
#
# AI THẮNG KHI CẢ HAI CÙNG NÓI: MÔI TRƯỜNG. Cùng lệ với `nhatky.muc_hien_tai()` («biến môi
# trường vẫn thắng»), và vì một lý do cụ thể: `RETOUCH_GPU=1 python -m server.serve` là cách
# kỹ thuật viên ép một đường để TRUY LỖI — một cái núm lặng lẽ đè lên nó là biến phép truy lỗi
# thành phép đoán. `_GPU_ENV_NGOAI` chụp ảnh môi trường LÚC IMPORT module này, tức trước mọi
# lời gọi `ap_lua_chon_gpu_mau` (hàm ấy nằm trong chính module này, nên muốn gọi được thì phải
# import xong) — nhờ đó «do người ngoài đặt» và «do chính ta vừa ghi» không bao giờ lẫn nhau.

#: Tên hai biến môi trường, theo đúng thứ tự lập luận: cổng ④ (chỉ preview) rồi cổng đoạn màu
#: (preview NÉT + export). Bật MỘT mình `RETOUCH_GPU` là mở preview mà không mở export ⇒ «duyệt
#: một đằng nhận một nẻo»; vì vậy một công tắc của người dùng phải ghi CẢ HAI, không bao giờ một.
TEN_ENV_GPU_MAU = ("RETOUCH_GPU", "RETOUCH_GPU_MAU")

#: Môi trường có sẵn cờ nào lúc import? (chụp một lần, cố ý không làm mới — xem khối trên)
_GPU_ENV_NGOAI = {ten: (os.environ.get(ten) is not None) for ten in TEN_ENV_GPU_MAU}


def gpu_mau_do_moi_truong() -> bool:
    """Có ai ở NGOÀI tiến trình ép hai cờ này không (⇒ núm cấu hình bị bỏ qua)."""
    return any(_GPU_ENV_NGOAI.values())


def ap_lua_chon_gpu_mau(bat: bool) -> dict:
    """
    Áp lựa chọn «dùng GPU cho đoạn màu» đã lưu lên hai biến môi trường. Trả về lời khai.

    Gọi từ ĐÚNG hai chỗ, cả hai trong `server/service.py`: lúc boot (đọc `tuning.json`) và
    ngay sau `PUT /tuning`. Không áp lúc `import` vì file cấu hình là việc của tầng server —
    `retouch/*` phải nạp được trên một máy không có thư mục cấu hình nào.

    Đặt cờ thì `mlx` MỚI được nạp, và nạp muộn là chủ đích: máy Windows/Intel không trả một xu
    nào cho đường này khi núm tắt (cùng lập luận thứ-tự-cổng ở `gpu_dang_dung`).
    """
    if gpu_mau_do_moi_truong():
        return {"apDung": False, "bat": gpu_mau_yeu_cau(), "nguon": "moi-truong",
                "lyDo": "biến môi trường do người ngoài đặt — núm cấu hình bị bỏ qua"}
    for ten in TEN_ENV_GPU_MAU:
        if bat:
            os.environ[ten] = "1"
        else:
            # XOÁ chứ không ghi "0": `gpu_yeu_cau` chỉ coi 1/true/yes/on là bật, nên "0" cũng
            # tắt — nhưng để lại một biến môi trường thừa là để lại một vật cho lần soi sau
            # hiểu nhầm là «có ai đó đang ép cờ».
            os.environ.pop(ten, None)
    return {"apDung": True, "bat": bool(bat), "nguon": "nut-cau-hinh",
            "dangDung": gpu_mau_dang_dung() if bat else False}


def _mls_mlx_fn(mx_):
    """
    Thân `_solve` CHÉP NGUYÊN VĂN sang MLX, bọc `mx.compile`.

    NGUỒN: spike `do8_mls_mlx.py` (đo 06/08, bàn đo nháp không còn trong kho) — công thức đã kiểm
    trên 27 cú solve thật (có `mass` line-handle). KHÔNG viết lại từ đầu ở đây: mọi sai lệch so với
    spike là một rủi ro MỚI chưa ai đo.

    `mx.compile` đo được 17,1 → 11,6 ms ở n=157 (bàn nghiệm bản nối `do10_engine_gpu.py`, 06/08 — không
    còn trong kho; bảng phí biên dịch từng shape chép ngay dưới).

    CÂU HỎI ĐÃ HỎI VÀ ĐÃ ĐO: cache của `mx.compile` theo SHAPE, mà n điểm điều khiển đổi theo
    ảnh và theo nhóm (78 / 88 / 157) — vậy lần đầu MỖI shape có làm khung ĐẦU chậm hơn không?
    Đo lần-đầu-mỗi-shape so với p50 sau đó, trên đúng dữ liệu thật:

        n= 78   lần đầu  8,7 ms · sau đó  7,5 ms   → phí biên dịch ≈ +1,2 ms
        n= 88   lần đầu  7,7 ms · sau đó  7,8 ms   → ≈ 0
        n=157   lần đầu 11,4 ms · sau đó 11,6 ms   → ≈ 0

    Tức phí biên dịch nằm TRONG NHIỄU (đo lại đường MLX trần cũng cho lệch cùng cỡ, cả hai
    chiều), và khung ĐẦU của một shape mới vẫn nhanh hơn hẳn 17 ms của MLX trần và 59 ms của
    CPU. GIỮ BẬT: không có đánh đổi nào để cân nhắc ở đây.
    """
    global _MLS_MLX_FN
    if _MLS_MLX_FN is None:
        def _than(src_m, dst_m, grid_m, mass_m, alpha):
            eps = mx_.array(np.float32(1e-8))
            v = grid_m
            d = v[:, None, :] - src_m[None, :, :]
            w = mass_m[None, :] / (mx_.sum(d * d, axis=2) ** alpha + eps)
            ws = mx_.sum(w, axis=1, keepdims=True)
            p_star = mx_.sum(w[:, :, None] * src_m[None], axis=1) / ws
            q_star = mx_.sum(w[:, :, None] * dst_m[None], axis=1) / ws
            p_hat = src_m[None] - p_star[:, None, :]
            q_hat = dst_m[None] - q_star[:, None, :]
            a = q_hat[:, :, 0] * p_hat[:, :, 0] + q_hat[:, :, 1] * p_hat[:, :, 1]
            b = q_hat[:, :, 0] * p_hat[:, :, 1] - q_hat[:, :, 1] * p_hat[:, :, 0]
            u = v - p_star
            fx = mx_.sum(w * (a * u[:, 0:1] + b * u[:, 1:2]), axis=1)
            fy = mx_.sum(w * (a * u[:, 1:2] - b * u[:, 0:1]), axis=1)
            f = mx_.stack([fx, fy], axis=1)
            n = mx_.linalg.norm(f, axis=1, keepdims=True)
            r = mx_.linalg.norm(u, axis=1, keepdims=True)
            return mx_.where(n > eps, f / mx_.maximum(n, eps) * r, u) + q_star

        _MLS_MLX_FN = mx_.compile(_than) if GPU_COMPILE else _than
    return _MLS_MLX_FN


#: MỘT LUỒNG MỘT LÚC TRÊN METAL — KHOÁ NÀY KHÔNG PHẢI PHÒNG XA, NÓ CHỐNG SẬP TIẾN TRÌNH.
#:
#: Hai luồng cùng gọi `_mls_gpu` giết CẢ TIẾN TRÌNH: SIGSEGV(139)/SIGABRT(134) kèm assertion
#: của Metal — «Completed handler provided after commit call» / «A command encoder is already
#: encoding». Phản biện độc lập 07/08 đo: 2 luồng nghỉ 0 ms chết 5/5 lượt, nghỉ 50 ms (thưa hơn
#: engine thật) vẫn chết 4/5, và ở mức `Session.render` song song đúng hình dạng server thì
#: chết 3/8. Một shape duy nhất cũng chết ⇒ không phải cache của `mx.compile`.
#:
#: `try/except` trong `mls_rigid` KHÔNG đỡ được: tiến trình chết trước khi Python thấy gì —
#: không log, không stack trace, app chỉ đơn giản biến mất giữa lúc người ta kéo thanh.
#:
#: VỚI TỚI ĐƯỢC TỪ APP: `service.py` dựng `ThreadingHTTPServer`, mà `Session._lock` chỉ nối
#: tiếp TRONG MỘT phiên. Hai ảnh khác nhau = hai phiên = hai luồng, giữa chúng không có khoá
#: nào. Đây là đường thật, không phải ca phòng thí nghiệm.
#:
#: GIÁ: gần bằng không. Solve trên GPU là 7–15 ms, và đường CPU (vốn song song được) KHÔNG đi
#: qua khoá này — chỉ nhánh GPU xếp hàng, mà nhánh GPU chỉ bật khi có cờ.
#: **RLOCK CHỨ KHÔNG PHẢI LOCK (đổi 23/08/2026) — đổi để CHỐNG TREO, không phải để nới lỏng.**
#: Mệnh đề K8 canh là «hai LUỒNG không được cùng vào Metal»; `RLock` giữ nguyên mệnh đề đó
#: từng chữ (luồng khác vẫn bị chặn y hệt) và chỉ bỏ đi một cách hỏng KHÁC: cùng MỘT luồng vào
#: khoá hai lần thì `Lock` thường TREO CỨNG, không log, không timeout.
#: Vì sao nó thành nguy cơ thật đúng hôm nay: trước phiên này chỉ có hai chỗ cầm khoá
#: (`_mls_gpu`, `color_gpu.doan_camera_raw`) và chúng rời nhau. Nay có chỗ thứ ba
#: (`masks._ellipse_gpu`) và mask thì được gọi từ khắp nơi — chỉ cần một ngày nào đó một node
#: GPU gọi một node GPU khác là app đứng hình. Đã trả giá NGAY trong phiên này: một bộ đo bọc
#: `color._doan_tinh` trong khoá rồi gọi `doan_camera_raw` (vốn tự cầm khoá) — tiến trình treo
#: 20 phút không một dòng log, đúng cái triệu chứng khó chẩn nhất.
#: Nhân quả của chính K8 vẫn được test canh và VẪN ĐÚNG với `RLock`: đột biến gỡ khoá ở
#: `masks._ellipse_gpu` (4 luồng × 25 lượt) chết 3/3 — mã 134 (SIGABRT «_status <
#: MTLCommandBufferStatusCommitted») và 139 (SIGSEGV); bản có khoá qua 82/82 test.
_GPU_LOCK = threading.RLock()


def _mls_gpu(mx_, src: np.ndarray, dst: np.ndarray, grid: np.ndarray,
             mass_v: np.ndarray, alpha: float) -> np.ndarray:
    """Trọn vòng np → GPU → solve → np. `mass_v` là mass ĐÃ kẹp của đường CPU, không phải mass thô.

    Toàn thân nằm trong `_GPU_LOCK` — xem khối chú thích ngay trên: đây là chốt chống SẬP
    TIẾN TRÌNH, không phải chống sai số. Bao trọn cả `mx_.array(...)` và `np.array(out)` chứ
    không riêng lời gọi `fn`: lỗi Metal đo được nằm ở tầng command-encoder, tức cả khâu nạp
    mảng lên thiết bị lẫn khâu đọc kết quả về đều thuộc vùng phải nối tiếp.
    """
    with _GPU_LOCK:
        fn = _mls_mlx_fn(mx_)
        out = fn(mx_.array(src), mx_.array(dst),
                 mx_.array(np.ascontiguousarray(grid, np.float32)),
                 mx_.array(mass_v), alpha)
    # `copy=True`: mảng trả về phải SỞ HỮU bộ nhớ của nó. Bản không sao chép chia bộ đệm với
        # `mlx`, và người gọi ngay dưới còn khoá `writeable=False` rồi giữ mảng đó trong ô nhớ
        # suốt cú kéo — một mảng có vòng đời do thư viện khác quyết định thì không thuộc về ô
        # nhớ nào. Giá: 295 KB, dưới 0,1 ms trên tổng 10,7 ms.
        return np.array(out, dtype=np.float32, copy=True)


def mls_rigid(src: np.ndarray, dst: np.ndarray, grid: np.ndarray,
              alpha: float = 1.0, chunk: int = _CHUNK_AUTO,
              mass: np.ndarray | None = None, *, gpu: bool = False) -> np.ndarray:
    """
    Biến dạng `grid` theo cặp điểm điều khiển (`src` → `dst`), biến thể RIGID.

    Công thức (Schaefer 2006, mục 2.3), viết lại cho vectorised:

        w_i = m_i / |p_i - v|^(2α)
        p*, q* = trọng tâm có trọng số của p và q
        p̂ = p − p*,   q̂ = q − q*
        a_i = q̂_i · p̂_i          (tích vô hướng)
        b_i = q̂_i.x·p̂_i.y − q̂_i.y·p̂_i.x   (tích có hướng)
        u   = v − p*
        f̄  = Σ w_i · [ a_i·u.x + b_i·u.y ,  a_i·u.y − b_i·u.x ]
        f(v) = |u| · f̄/|f̄| + q*

    `m_i` mặc định bằng 1 nên đường point-handle cũ giữ nguyên từng bit. Khi truyền `mass`,
    mỗi điểm là một mẫu tích phân của **line handle** và `m_i` là độ dài cung mà mẫu đại diện.
    Đây là dạng số của mục 3 bài báo Schaefer 2006, không phải tăng thêm pin landmark.

    Dạng [a, b] rút gọn được là vì tích của hai ma trận 2×2 trong bài báo có cấu trúc phức —
    khai triển ra chỉ còn hai đại lượng vô hướng. Không rút gọn thì phải cấp phát một mảng
    (điểm × control × 2 × 2), tức hàng chục GB ở lưới 192².

    CHIA MẢNH vì cùng lý do: (65536 × 300) float32 đã là 78 MB cho MỘT mảng trung gian, và
    hàm này dùng chừng sáu mảng như thế.

    `gpu=True` là lời khai «TÔI ĐANG Ở ĐƯỜNG XEM TRƯỚC» — nó chỉ MỞ cổng ④, ba cổng còn lại
    (cờ `RETOUCH_GPU`, `mlx` nạp được, nền arm64/darwin) vẫn phải tự đúng. Mặc định `False` để
    mọi người gọi chưa biết chuyện này — kể cả `bench/` và `protect.py` — ở nguyên trên CPU.
    """
    src = np.asarray(src, np.float32)
    dst = np.asarray(dst, np.float32)
    if mass is None:
        mass_v = np.ones(len(src), np.float32)
    else:
        mass_v = np.asarray(mass, np.float32).reshape(-1)
        if len(mass_v) != len(src):
            raise ValueError(f"mass có {len(mass_v)} phần tử, control có {len(src)}")
        mass_v = np.maximum(mass_v, np.float32(1e-8))

    # ── CỔNG GPU. Bốn điều kiện, thiếu một là rơi thẳng xuống đường CPU bên dưới ───────────────
    # `chunk` khác mặc định cũng đi CPU: mảnh do người gọi chọn là công cụ ĐO của `bench`, và
    # một phép đo so hai cấu hình `chunk` mà nửa số lượt lén chạy trên GPU là một phép đo hỏng.
    if gpu and chunk == _CHUNK_AUTO and gpu_dang_dung(True):
        try:
            ket = _mls_gpu(_mlx_core(), src, dst, grid, mass_v, float(alpha))
            # GÁN chứ không `update`: lời khai phải tả ĐÚNG lượt này, không được để sót khoá
            # của lượt trước làm người đọc tưởng con số `n` là của lượt đang xem.
            GPU_LAST.clear()
            GPU_LAST.update(used=True, reason="", n=len(src), diem=len(grid))
            return ket
        except Exception as exc:
            # KHÔNG NÉM. Bóp mặt không được phép chết vì một đường tăng tốc tuỳ chọn — hỏng thì
            # khung này tính lại trên CPU, chậm hơn 45 ms và không ai mất gì ngoài 45 ms đó.
            GPU_LAST.clear()
            GPU_LAST.update(used=False, reason=f"loi:{type(exc).__name__}")
    else:
        GPU_LAST.clear()
        GPU_LAST.update(used=False, reason="cong-dong")

    out = np.empty_like(grid, dtype=np.float32)
    eps = np.float32(1e-8)

    def _solve(s: int) -> None:
        v = grid[s:s + chunk].astype(np.float32)                    # (m, 2)
        d = v[:, None, :] - src[None, :, :]                          # (m, n, 2)
        w = mass_v[None, :] / (np.sum(d * d, axis=2) ** alpha + eps) # (m, n)
        ws = w.sum(1, keepdims=True)

        p_star = (w[:, :, None] * src[None]).sum(1) / ws             # (m, 2)
        q_star = (w[:, :, None] * dst[None]).sum(1) / ws

        p_hat = src[None] - p_star[:, None, :]                       # (m, n, 2)
        q_hat = dst[None] - q_star[:, None, :]

        a = q_hat[:, :, 0] * p_hat[:, :, 0] + q_hat[:, :, 1] * p_hat[:, :, 1]
        b = q_hat[:, :, 0] * p_hat[:, :, 1] - q_hat[:, :, 1] * p_hat[:, :, 0]

        u = v - p_star
        fx = (w * (a * u[:, 0:1] + b * u[:, 1:2])).sum(1)
        fy = (w * (a * u[:, 1:2] - b * u[:, 0:1])).sum(1)

        f = np.stack([fx, fy], axis=1)
        n = np.linalg.norm(f, axis=1, keepdims=True)
        r = np.linalg.norm(u, axis=1, keepdims=True)
        out[s:s + chunk] = np.where(n > eps, f / np.maximum(n, eps) * r, u) + q_star

    # CHIA LUỒNG. Mỗi mảnh chỉ đọc `grid`, `src`, `dst` và ghi vào một LÁT CẮT RIÊNG của `out` —
    # không có trạng thái chung, không có thứ tự nào phải giữ.
    #
    # VÌ SAO ĐÁNG LÀM: NumPy chạy MỘT luồng. `a*b`, `np.where`, `np.clip`, `np.sum` đều một nhân,
    # trong khi OpenCV tự chia. Đo được: engine dùng khoảng 2–3 trên 10 nhân của máy này, và
    # `mls_rigid` là stage NumPy thuần nặng nhất — 220 ms mỗi lần kéo khi bóp mặt đang bật.
    # Chia luồng đưa nó về 32 ms, và **đo được `max|Δ| = 0.00e+00`**: cùng phép cộng, cùng thứ
    # tự, chỉ khác nhân nào chạy. Không đánh đổi chất lượng lấy tốc độ — không có gì để đánh đổi.
    #
    # KÍCH THƯỚC MẢNH PHẢI CHIA CHO SỐ LUỒNG, KHÔNG PHẢI MỘT HẰNG SỐ.
    #
    # Đây là lỗi của bản chia luồng đầu tiên: `chunk` để nguyên 16384 trong khi lưới mặc định
    # là 192² = 36 864 điểm, nên chỉ sinh ra CEIL(36864/16384) = 3 mảnh. Pool có 8 luồng mà chỉ
    # bao giờ nhận 3 việc — 5 nhân nằm không, và tốc độ đo được chỉ 1.83× thay vì mức lẽ ra.
    # Lỗi này câm: kết quả vẫn đúng từng bit, chỉ là chậm hơn mức máy làm được.
    #
    # `chunk` truyền vào vẫn được tôn trọng để bench đo được từng cấu hình; chỉ khi để mặc định
    # thì mới tự chia theo số luồng.
    #
    # KHÔNG chỉnh nhỏ hơn nữa cho "vừa cache": đã thử, 16384→256 chỉ đổi 219.2→222.6 ms và 64
    # thì CHẬM HƠN (238.8 ms). Nút thắt là số nhân, không phải cache.
    if chunk == _CHUNK_AUTO:
        chunk = max(1024, -(-len(grid) // _POOL._max_workers))
    starts = range(0, len(grid), chunk)
    if len(grid) <= chunk:
        _solve(0)                       # một mảnh — dựng pool là lỗ vốn
    else:
        list(_POOL.map(_solve, starts))
    return out


# =================================================================================================
# Điểm điều khiển
# =================================================================================================

class _SoTheoLuong(MutableMapping):
    """`dict` RIÊNG TỪNG LUỒNG, cùng API dict — mọi chỗ đọc/ghi `LAST_GUARD` giữ nguyên chữ."""

    def __init__(self) -> None:
        self._tls = threading.local()

    def _d(self) -> dict:
        d = getattr(self._tls, "d", None)
        if d is None:
            d = self._tls.d = {}
        return d

    def __getitem__(self, k):
        return self._d()[k]

    def __setitem__(self, k, v) -> None:
        self._d()[k] = v

    def __delitem__(self, k) -> None:
        del self._d()[k]

    def __iter__(self):
        return iter(self._d())

    def __len__(self) -> int:
        return len(self._d())


#: Siêu dữ liệu của lần co gần nhất, để `pipeline` gắn vào response cho UI. Cấp module vì
#: `warp()` được gọi sâu trong chuỗi và không có đường trả giá trị phụ ra ngoài.
#: THEO LUỒNG (rà soát vòng 1 sau 3.4): từ TAY-A18 bộ số này hiện ra màn hình, mà ThreadingHTTPServer
#: + luồng tự làm ấm gọi `warp` song song — dict dùng chung thì lượt khác chen giữa warp và lúc
#: `render_preview` đọc/`GeomCache.put` chép là khung báo kẹp của công thức KHÁC (cùng khuôn `wrinkle._TLS`).
LAST_GUARD: MutableMapping = _SoTheoLuong()

#: Trần số điểm điều khiển. Đo được: ms = 0.343*n − 3.6 ở lưới 192², nên 149 điểm ≈ 47.7 ms —
#: vừa ngân sách 50 ms/khung. Vượt trần thì `anatomy.build` tự thưa hoá đều, không bỏ slider nào.
_ANATOMY_BUDGET = 149

#: Số tia KHÔNG phải chân tóc tối thiểu để được phép bắc cầu qua cung chân tóc — xem
#: `_outline_without_hairline`. 64/192 = một phần ba vòng; dưới mức đó thì cây cầu dài hơn phần
#: đo được và đường ra là suy diễn chứ không phải số đo. Đo trên hai ảnh tóc xoã của bộ demo:
#: ranh giới da/tóc chiếm 114 và 127 trên 192 tia, tức chúng rơi đúng vào nhánh bỏ qua này.
_HAIRLINE_MIN_KEEP = 64


def control_points(face: Face, p: ReshapeParams,
                   boundary_xy: np.ndarray | None = None
                   ) -> tuple[np.ndarray, np.ndarray]:
    """
    Cặp (nguồn, đích) toạ độ pixel cho MLS, gồm cả vòng neo — `anatomy.build` trên params ĐÃ KẸP.

    Điểm điều khiển chọn theo GIẢI PHẪU (`anatomy.SPEC`), không theo bước nhảy chỉ số. Đường lấy
    thưa cũ (`oval[::3]` + `pts[::12]`, xoá 23/09) đo trên 396 ảnh: 5 slider CHẾT hoàn toàn, 13
    slider biên độ dưới 3% IPD, rò vào tóc tới 47% (temple_r), hai bên nhận số điểm chênh gấp đôi.

    `anatomy.build` trả HỢP của mọi slider đang khác 0, điểm hỗ trợ và vòng neo — sắp theo (vai
    trò, chỉ số landmark) nên TẤT ĐỊNH giữa các khung. Trần `_ANATOMY_BUDGET` điểm = 50 ms/khung.
    `boundary_xy` (mép da thật từ `contour.face_boundary`) có thì neo viền chiếu ra đúng silhouette
    — xem `anatomy._outline_projection`.

    Warp theo nhóm (`_grouped_protected_displacement`) gọi `anatomy.build` từng nhóm; hàm này là
    cửa MỘT-LƯỢT cho `displacement()` và các bàn đo.
    """
    return anatomy.build(face, normalize_params(p), budget=_ANATOMY_BUDGET, boundary_xy=boundary_xy)


# =================================================================================================
# Áp dụng
# =================================================================================================


def is_identity(p: ReshapeParams) -> bool:
    """True nếu không slider nào được kéo — pipeline bỏ hẳn bước warp."""
    from dataclasses import fields
    return all(float(getattr(p, f.name, 0.0)) == 0.0 for f in fields(p))


# --------------------------------------------------------------------------------------
# Nhớ trường dịch chuyển — quy ước số 3, áp cho việc phụ thuộc THAM SỐ chứ không phụ thuộc ảnh
# --------------------------------------------------------------------------------------
#
# `displacement()` KHÔNG đọc một pixel nào: nó chỉ nhận khổ ảnh, khuôn mặt, nhóm slider bóp mặt
# và bảng tuning. Nên khi người dùng kéo thanh MÀU — tức gần như toàn bộ thời gian ngồi chỉnh —
# nó tính lại y hệt kết quả cũ. Đo được: 232 ms mỗi khung xem trước, 1211 ms mỗi lần export.
#
# VÌ SAO KHÔNG treo vào `MaskCache` như `blemish._SPOT_CACHE`: `pipeline.apply` dựng một
# `MaskCache(out, face, t)` MỚI ngay trước mỗi lần warp (nó cần khung ĐẦY ĐỦ, còn cache của
# Session dựng trên mảnh cắt). Khoá theo đối tượng đó thì không bao giờ trúng — cache mới toanh
# và bị thu hồi ngay sau đó. Khoá theo NỘI DUNG thì đúng bất kể ai dựng cache nào.
#
# KHOÁ THEO TOÀN BỘ BẢNG TUNING, KHÔNG PHẢI MỘT DANH SÁCH CHỌN TAY. Đây là khác biệt có chủ ý
# so với `blemish._tuning_sig`. Thiếu một trường trong khoá ở đây không ném ngoại lệ và không
# làm hỏng gì trông thấy — nó chỉ lặng lẽ warp bằng tham số CŨ. Danh sách tay còn hỏng thêm một
# lần nữa về sau, khi ai đó thêm slider mới và không nhớ ra file này. Cái giá của việc khoá cả
# bảng: đổi BẤT KỲ núm nào cũng mất hiệu lực — nhưng núm chỉ đổi khi người dùng sửa Control
# Center, vốn đã kéo theo dựng lại toàn bộ. Đổi một lớp lỗi im lặng lấy một khoản phí bằng 0.
#
# VÀI Ô Ở KHỔ XEM TRƯỚC, ĐÚNG MỘT Ô Ở KHỔ ĐẦY ĐỦ. Mỗi mục là hai mảng float32 cỡ ảnh: 13 MB ở
# khổ xem trước, 360 MB ở 45 MP. Bản trước giữ đúng MỘT ô ở mọi khổ, và một ô là đủ cho ảnh có
# MỘT khuôn mặt — nhưng ảnh có hai người thì `pipeline` gọi `warp()` một lần cho mỗi mặt, hai lời
# gọi liên tiếp có chữ ký mặt khác nhau, nên ô duy nhất bị đá ra ở CẢ HAI lượt, ở MỌI khung, kể
# cả khi người dùng chỉ kéo thanh màu. Đo được ở 1600px: ảnh một mặt 249 ms một khung, ảnh hai mặt
# 1814 ms — chậm 7,3 lần chứ không phải gấp đôi. Cùng một đường trượt đó cũng nổ khi duyệt ảnh
# theo lô. Trần ô nhớ đặt theo KHỔ để lời cảnh báo về RAM ở đoạn trên vẫn được tôn trọng nguyên
# vẹn: ở 45 MP vẫn đúng một ô như cũ, không thêm một byte nào.
_DISP_MEMO = None       # gán ở dưới, sau khi `_Slots` được định nghĩa

#: Cache NHỎ cho đường production mới: giữ các field ở lưới MLS (mặc định 192²), không giữ
#: năm field cỡ ảnh. Ở export 45 MP, cache năm cặp float32 full-res có thể vượt 1.8 GB.
#: Lưới thô của năm nhóm chỉ khoảng 1.5 MB, đủ để kéo màu mà không phải giải MLS lại.
_GROUP_GRID_MEMO = None


#: Ranh giới "khổ xem trước" / "khổ đầy đủ" cho trần ô nhớ, tính bằng số pixel. 1600×1067 = 1,7 MP
#: và 900×600 = 0,54 MP đều nằm dưới; ảnh máy ảnh 44,8 MP nằm trên. Đặt ở 4 MP để một màn hình
#: 4K (8,3 MP) vẫn bị coi là khổ lớn — ô nhớ ở đó đã tốn 66 MB mỗi cặp.
MEMO_PREVIEW_PX = 4_000_000

#: Số ô ở khổ xem trước. 3 vì ảnh gia đình bốn người là chuyện thường ngày ở studio, mà mỗi khuôn
#: mặt thêm vào là một khoá riêng; 3 ô che được ảnh 2–3 người mà chỉ tốn 39 MB ở 1600px.
MEMO_SLOTS_PREVIEW = 3


class _Slots:
    """
    Ô nhớ giữ VÀI mục gần nhất, trần đặt theo khổ ảnh của chính mục đó.

    Vì sao không dùng `functools.lru_cache`: khoá ở đây là tuple lồng nhau chứa `bytes` băm và
    tuple dataclass — băm được, nhưng trần phải phụ thuộc KHỔ ẢNH của từng mục chứ không phải một
    con số cố định, và đó là điều `lru_cache` không làm được. Ở 45 MP một mục là 360 MB; giữ
    "vài cái gần đây" ở đó là cách chắc chắn nhất ăn hết RAM — đúng cảnh báo đã ghi bên trên.

    Vì sao so khoá bằng `==` chứ không băm: khoá chứa tuple dataclass toàn số thực, và danh sách
    dài nhất là 3 — quét tuyến tính 3 phép so tuple rẻ hơn nhiều so với băm lại toàn bộ khoá.
    """

    __slots__ = ("_items",)

    def __init__(self) -> None:
        self._items: list = []

    def get(self, key):
        """Trả giá trị, hoặc `None` nếu trượt. Không mục nào trong file này có giá trị `None`."""
        for i, (k, v) in enumerate(self._items):
            if k == key:
                if i != len(self._items) - 1:      # đưa lên cuối = vừa dùng
                    self._items.append(self._items.pop(i))
                return v
        return None

    def put(self, key, value, shape, slots: int | None = None) -> None:
        """`slots` ghi đè trần suy từ khổ ảnh — dùng cho ô nhớ giữ mảng LƯỚI chứ không phải mảng
        cỡ ảnh, nơi lời cảnh báo RAM theo khổ không áp dụng (xem `_GROUP_ONE_MEMO`)."""
        for i, (k, _) in enumerate(self._items):
            if k == key:
                self._items.pop(i)
                break
        self._items.append((key, value))
        limit = _memo_slots(shape) if slots is None else int(slots)
        while len(self._items) > limit:
            self._items.pop(0)                     # cũ nhất ra trước

    def clear(self) -> None:
        self._items.clear()

    def __len__(self) -> int:
        return len(self._items)


def _memo_slots(shape) -> int:
    """Trần số ô cho một khổ ảnh. Khổ đầy đủ về đúng 1 ô — hành vi y hệt bản trước."""
    h, w = int(shape[0]), int(shape[1])
    return MEMO_SLOTS_PREVIEW if h * w <= MEMO_PREVIEW_PX else 1


_DISP_MEMO = _Slots()
_GROUP_GRID_MEMO = _Slots()

#: Ô nhớ TỪNG NHÓM — thứ chữa cái lãng phí lớn nhất của đường kéo slider (đo 04/08/2026).
#:
#: `_GROUP_GRID_MEMO` khoá bằng TOÀN BỘ `ReshapeParams`, nên nhích một thanh là cả sáu nhóm
#: trượt ô nhớ và phải giải MLS lại từ đầu. Đo trên demo_train_1 @1600: một nhóm bật 157,7 ms,
#: sáu nhóm bật 349,5 ms (+122%), `mls_rigid` chạy 6 lần mỗi khung, memo trúng 0/trượt 6 — dù
#: năm nhóm kia có tham số y hệt khung trước.
#:
#: Ô này khoá theo (tên nhóm, tham số CỦA RIÊNG nhóm đó, chữ ký mặt, khổ, lưới). Kéo `jaw_l`
#: thì nhóm mắt/mũi/miệng trúng nguyên, chỉ nhóm viền phải giải lại.
#:
#: TRẦN Ô PHẢI RỘNG HƠN `_GROUP_GRID_MEMO`, và đây là chỗ dễ sập bẫy cũ: ảnh HAI KHUÔN MẶT gọi
#: `warp()` một lần mỗi mặt với chữ ký mặt khác nhau, nên trần quá hẹp là hai mặt đá nhau ra ở
#: mọi khung — đúng cái đã đo được 7,3 lần chậm hơn (xem khối `_DISP_MEMO`). Mỗi mục chỉ là hai
#: mảng lưới 192² float32 ≈ 295 KB, nên nuôi rộng rẻ hơn nhiều so với giải lại MLS.
_GROUP_ONE_MEMO = _Slots()

#: 6 nhóm × 2 mặt × 2 (khung nháp và khung chốt xen kẽ nhau suốt cú kéo) = 24, cộng biên.
#: Chỉ áp ở khổ xem trước — đường export đi một lần một tham số nên ô nhớ không mua được gì mà
#: giữ mảng lưới của 45 MP thì tốn thật.
GROUP_ONE_SLOTS = 32


def _face_sig(face: Face) -> tuple:
    """Chữ ký NỘI DUNG của khuôn mặt. `id()` không dùng được: địa chỉ vừa thu hồi được cấp lại."""
    def h(a) -> bytes:
        arr = np.ascontiguousarray(np.asarray(a, np.float32))
        return hashlib.blake2b(arr.tobytes(), digest_size=16).digest()
    # `pts` quyết định điểm điều khiển, `oval` quyết định vùng suy giảm — cả hai đều được đọc.
    return (h(face.pts), h(face.oval), float(face.ipd))


def _disp_key(shape: tuple[int, int], face: Face, p: ReshapeParams, t: EngineTuning) -> tuple:
    return (shape, _face_sig(face), dataclasses.astuple(p), dataclasses.astuple(t))


def _mask_sig(mc) -> bytes:
    """
    Chữ ký NỘI DUNG của `MaskCache`, băm MỘT LẦN rồi gắn lên chính đối tượng.

    Vì sao cần: mặt nạ bảo vệ đọc PIXEL của ảnh, thứ `_disp_key` hoàn toàn không nhìn thấy —
    nó chỉ băm landmark và tham số. Không có chữ ký này thì hai ảnh khác nhau mà landmark trùng
    (cùng một người, hai file) chia nhau một mục trong ô nhớ.

    Vì sao KHÔNG dùng `id(mc)`: địa chỉ vừa thu hồi được cấp lại cho đối tượng mới — chính cái
    bẫy đã ghi ở `_face_sig`. Băm nội dung thì đúng bất kể ai dựng cache nào.

    Băm trên bản thu nhỏ 64 px: đủ để hai ảnh khác nhau ra hai chữ ký, và rẻ tới mức không đáng
    kể về hiệu năng. Kết quả gắn lên `mc` nên mỗi phiên chỉ trả giá một lần.
    """
    got = getattr(mc, "_reshape_sig", None)
    if got is not None:
        return got
    a = np.asarray(mc.bgr)
    small = cv2.resize(a, (64, 64), interpolation=cv2.INTER_AREA)
    sig = hashlib.blake2b(np.ascontiguousarray(small).tobytes(), digest_size=16).digest()
    try:
        mc._reshape_sig = sig
    except Exception:
        pass                                  # đối tượng dùng __slots__ — chịu giá mỗi lần gọi
    return sig


#: Hàng rào chỉ phụ thuộc ẢNH + KHUÔN MẶT, không phụ thuộc một giá trị slider nào — nhưng bản
#: trước tính lại NỬA SAU của nó ở MỌI khung hình.
#:
#: Bản trước nhớ `d_out` (khoảng cách ra ngoài viền mặt) rồi mỗi khung dựng lại hệ số suy giảm
#: `k = smoothstep(clip((fo − d)/(fo − fi)))`. Nhưng `k` phụ thuộc ĐÚNG CÙNG bộ khoá cộng thêm
#: hai núm `warp_fade_in/out` — nghĩa là nó cũng đứng yên suốt một cú kéo. Đo được cái giá của
#: việc dựng lại nó: 0,96 ms ở 900px · 2,96 ms ở 1600px · **89,4 ms mỗi lần xuất file 45 MP**.
#: Nhớ thẳng `k` là cùng phép tính, cùng dữ liệu, chỉ là không tính lại — 0 rủi ro chất lượng.
#:
#: VÀ NHỚ LUÔN HỘP BAO. `k` bằng 0 TUYỆT ĐỐI ở mọi nơi cách viền mặt quá `warp_fade_out` (0,75
#: IPD): clip đưa về 0 rồi smoothstep(0) = 0. Mọi phép nhân với vùng đó cho ra đúng 0.0 — không
#: phải xấp xỉ, mà là đồng nhất theo kiến trúc. Đo trên ảnh bán thân: hộp đó chỉ chiếm 34,4 %
#: khung hình, tức gần hai phần ba số pixel đang được nhân với 0 rồi cộng vào một mảng zero.
#: Hộp được đo MỘT LẦN ở đây (quét cả khung, chính xác tuyệt đối) rồi dùng lại mọi khung sau.
#:
#: KHÔNG nhớ `d_out` nữa: nó chỉ là nguyên liệu để ra `k`, và giữ cả hai là 2 mảng float32 cỡ
#: ảnh (2 × 179 MB ở 45 MP). Giữ đúng một mảng — mà nay còn là mảng CẮT THEO HỘP, 62 MB.
_FADE_MEMO = _Slots()

#: Lề cộng thêm quanh hộp, tính bằng Ô LƯỚI MLS. Không cần cho tính đúng — mọi phép trong hộp
#: đều là phép TỪNG PIXEL, không đọc hàng xóm — nhưng một ô lưới là bảo hiểm rẻ cho người sau
#: thêm một phép có bán kính vào vòng lặp mà quên mất hộp. Giá đo được: hộp nở từ 34,4 % lên
#: 35,2 % khung hình.
FADE_BOX_MARGIN_CELLS = 1.0


def _guard_distance(shape: tuple[int, int], face: Face) -> np.ndarray:
    """
    Khoảng cách RA NGOÀI viền mặt, đơn vị IPD, 0 ở trong mặt.

    KHÔNG còn ô nhớ riêng: người gọi duy nhất là `_fade_field`, và thứ đáng nhớ là `k` chứ không
    phải nguyên liệu của nó. Nhớ cả hai chỉ tăng gấp đôi RAM để tiết kiệm đúng 0 ms.
    """
    h, w = shape
    inside = np.zeros((h, w), np.uint8)
    cv2.fillPoly(inside, [np.round(face.oval).astype(np.int32)], 255)
    d = (cv2.distanceTransform(255 - inside, cv2.DIST_L2, 3).astype(np.float32)
         / max(float(face.ipd), 1e-6))
    return d


def _fade_field(shape: tuple[int, int], face: Face, t: EngineTuning
                ) -> tuple[np.ndarray, tuple[int, int, int, int]]:
    """
    Hệ số hàng rào nền ĐÃ smoothstep, CẮT THEO HỘP, kèm chính cái hộp `(y0, y1, x0, x1)`.

    Hợp đồng với người gọi — đọc kỹ, cả tính đúng lẫn tốc độ đều dựa vào nó:

        · mảng trả về ứng với `fade_đầy_đủ[y0:y1, x0:x1]`, TỪNG BIT;
        · ngoài hộp, `fade` bằng **đúng 0.0**, nên mọi `dx * fade` ở đó bằng đúng 0.0 và mọi
          phép cộng dồn ở đó không đổi gì. Đây là lý do vòng lặp được phép bỏ qua chúng.

    Mảng để CHỈ ĐỌC (xem ghi chú chỉ-đọc ở `displacement`): nó sống qua nhiều khung.
    """
    h, w = int(shape[0]), int(shape[1])
    fade_in = float(t.warp_fade_in)
    fade_out = max(float(t.warp_fade_out), fade_in + 1e-3)
    key = ((h, w), _face_sig(face), fade_in, fade_out,
           int(np.clip(t.mls_grid, 64, 512)))
    hit = _FADE_MEMO.get(key)
    if hit is not None:
        return hit

    d_out = _guard_distance((h, w), face)

    # HỘP ĐO TRÊN CHÍNH `d_out`, không suy từ hình học của oval. `distanceTransform` với mặt nạ
    # 3×3 là phép XẤP XỈ khoảng cách Euclid (sai vài phần trăm cả hai chiều), nên một hộp suy ra
    # từ "oval nở thêm fade_out × IPD" có thể HẸP HƠN vùng thật vài pixel — và vài pixel bị bỏ
    # sót là vài pixel ảnh khác đi. Quét thật thì không có chỗ cho sai số đó.
    live = d_out < fade_out
    rows = np.flatnonzero(live.any(1))
    cols = np.flatnonzero(live.any(0))
    if len(rows) == 0 or len(cols) == 0:
        # Không một pixel nào chịu ảnh hưởng (mặt nằm ngoài khung?). Hộp rỗng-nhưng-hợp-lệ 1×1:
        # vòng lặp vẫn chạy đúng và trả về ánh xạ đồng nhất.
        box = (0, 1, 0, 1)
    else:
        g = int(np.clip(t.mls_grid, 64, 512))
        pad = int(np.ceil(FADE_BOX_MARGIN_CELLS * max(h, w) / max(g, 1)))
        box = (max(0, int(rows[0]) - pad), min(h, int(rows[-1]) + 1 + pad),
               max(0, int(cols[0]) - pad), min(w, int(cols[-1]) + 1 + pad))

    y0, y1, x0, x1 = box
    k = np.clip((fade_out - d_out[y0:y1, x0:x1]) / (fade_out - fade_in), 0.0, 1.0)
    k = (k * k * (3 - 2 * k)).astype(np.float32)        # smoothstep
    k.flags.writeable = False
    out = (k, box)
    _FADE_MEMO.put(key, out, (h, w))
    return out


#: BA TRƯỜNG TƯ THẾ ĐẦU — lời khai CÔNG KHAI của engine rằng nó ĐỌC ba trường này.
#:
#: Vì sao phải có một hằng số thay vì cứ viết tay tuple ở `_group_params`: `anatomy.SPEC` là
#: bảng tra duy nhất trả lời được câu "engine có đọc trường này không" cho MỌI trường khác, mà ba
#: cái này CỐ Ý nằm ngoài SPEC (lý do đầy đủ ở khối chú thích trong `_group_params` — SPEC khai
#: vùng ảnh hưởng + biên độ theo IPD, ba cái này khai theo ĐỘ). Không có hằng số này thì mọi
#: người đọc bên ngoài — trước hết là `tests/test_reshape_regression.py` §1.1 — chỉ còn SPEC làm
#: thước, và nó báo ba trường ĐANG CHẠY TỐT là "mồ côi".
#:
#: CÁI BẪY BỊ CHẶN: hằng số này là NGUỒN mà `_group_params` lặp qua, không phải một bản sao đặt
#: cạnh. Thêm một trục thứ tư mà quên khai vào đây thì `_group_params` KHÔNG đọc nó, và §1.1 đỏ
#: lên ngay với đúng tên trường — tức lời khai và đường chạy thật không thể trôi khỏi nhau.
HEADPOSE_KEYS = ("head_pitch", "head_yaw", "head_roll")

#: Hàng rào RIÊNG của Tư thế đầu, đo từ viền oval mesh 478 ra ngoài, đơn vị IPD.
#:
#: ═══ ĐO TỪ VIDEO ĐỐI CHIẾU EVOTO ↔ APP, 04/08/2026 ═══
#:
#: Đại ca quay hai clip cùng một ảnh, cùng thao tác kéo ba thanh Head Pose: một bên Evoto, một
#: bên app mình. Em dựng BẢN ĐỒ NHIỆT bằng độ lệch chuẩn theo thời gian của từng pixel — pixel
#: nào đổi trong suốt cú kéo thì sáng. Kết quả không cần diễn giải:
#:
#:     EVOTO     vệt nóng dừng ĐÚNG ở viền oval khuôn mặt. Mũ nồi, tóc, hai bím, vành tai, cổ,
#:               cổ áo — LẠNH TUYỆT ĐỐI, không một pixel nào đổi.
#:     APP MÌNH  vệt nóng tràn ra cả hai mảng tóc, xuống vai, ra cổ áo, tới tận bàn tay đang cầm
#:               thỏi son. Sáng rực dọc mép tóc.
#:
#: YÊU CẦU (chủ app): phạm vi xoay của Evoto chỉ cố định ở khung gương mặt, không lan ra cổ hay
#: lỗ tai — NẰM ĐÚNG KHỐI MESH 478.
#:
#: Vì sao hàng rào chung không dùng được cho nhóm này: `warp_fade_out = 0.75` của `tuning.py`
#: sinh ra cho các slider GỌT VIỀN, nơi kéo hàm vào thì tóc sát mặt PHẢI đi theo chút đỉnh mới
#: tự nhiên. Tư thế đầu thì ngược hẳn — nó là phép biến hình của cả tấm mặt, và thứ duy nhất
#: được đi theo là chính tấm mặt đó.
#:
#: 0,18 IPD ≈ 31 px trên ảnh IPD 173: đủ rộng để mép không thành vách, đủ hẹp để dừng trước chân
#: tóc. `fade_in = 0` nghĩa là bắt đầu tắt NGAY tại viền oval, không có vành phẳng nào ở ngoài.
HEAD_FADE_IN_IPD = 0.0
HEAD_FADE_OUT_IPD = 0.18


def _head_fade_field(shape: tuple[int, int], face: Face,
                     box: tuple[int, int, int, int]) -> np.ndarray:
    """
    Hàng rào riêng của Tư thế đầu, cắt theo ĐÚNG cái hộp mà `_fade_field` đã trả.

    Dùng chung hộp chứ không tự tính hộp riêng: hộp là thứ mọi nhóm cộng dồn vào, và hai hộp lệch
    nhau là hai nhánh chỉ số trôi khỏi nhau. Hàng rào này hẹp hơn hàng rào chung nên nó luôn nằm
    gọn trong hộp chung — phần thừa chỉ là số 0, không tốn gì ngoài một lượt quét trên hộp.
    """
    y0, y1, x0, x1 = box
    key = ((int(shape[0]), int(shape[1])), _face_sig(face), box,
           HEAD_FADE_IN_IPD, HEAD_FADE_OUT_IPD)
    hit = _HEAD_FADE_MEMO.get(key)
    if hit is not None:
        return hit
    d = _guard_distance(shape, face)[y0:y1, x0:x1]
    lo, hi = HEAD_FADE_IN_IPD, max(HEAD_FADE_OUT_IPD, HEAD_FADE_IN_IPD + 1e-3)
    k = np.clip((hi - d) / (hi - lo), 0.0, 1.0)
    k = (k * k * (3 - 2 * k)).astype(np.float32)           # smoothstep, cùng dạng `_fade_field`
    k.flags.writeable = False
    _HEAD_FADE_MEMO.put(key, k, shape)
    return k


_HEAD_FADE_MEMO = _Slots()


#: ═══════════════════════════════════════════════════════════════════════════════════════════════
#: ĐƯỜNG B — TƯ THẾ ĐẦU GIẢI BẰNG RASTERIZE TAM GIÁC ĐÍCH (`headpose.render_inverse`)
#: ═══════════════════════════════════════════════════════════════════════════════════════════════
#:
#: ĐỌC MỘT LẦN LÚC IMPORT — CỐ Ý, và đây là lý do chứ không phải cho tiện. Cờ này KHÔNG nằm trong
#: khoá của `_DISP_MEMO`, `_GROUP_GRID_MEMO`, `_GROUP_ONE_MEMO` hay `_HEAD_RASTER_MEMO`. Lật nó
#: giữa phiên thì ô nhớ giao lại trường của đường KIA và không log nào kêu. Hằng theo tiến trình
#: thì cái bẫy đó không tồn tại được. A/B chạy bằng HAI TIẾN TRÌNH:
#:      HEADPOSE_TAM_GIAC=0 …   → đường A, công thức nghịch giải tích (`headpose.displace`)
#:      HEADPOSE_TAM_GIAC=1 …   → đường B, rasterize tam giác đích (`headpose.render_inverse`)
#:
#: ═══ VÌ SAO CÓ ĐƯỜNG B — SỐ ĐO CỦA PHẦN DƯ NGHỊCH ĐẢO ═══
#:
#: Đường A tra chiều sâu `z` tại toạ độ ĐÍCH, trong khi nghịch đảo thật cần `z` tại toạ độ NGUỒN
#: chưa biết. Đó là xấp xỉ bậc nhất và phần dư của nó chính là shear. Đo trên `demo_train_36`
#: (lấy đỉnh nguồn S, tính đích D = S + displace(S, thuận), rồi hỏi đường A xem nguồn ở đâu):
#:      Ngẩng/Cúi +100   dư p95 3,18 px = 29,2 % biên độ
#:      Trái/Phải +100   dư p95 4,53 px = 38,4 % biên độ   (riêng cụm MẮT 3,37 px)
#:      Nghiêng   +100   dư p95 0,06 px =  1,1 % biên độ
#: NGHIÊNG chỉ sai 1,1 % vì nó là phép xoay TRONG mặt phẳng ảnh — nó không đọc z. Hai trục kia
#: đọc z và sai 29–38 %. Đó đúng là *"local shape của mắt, mũi và miệng vẫn bị stretch/shear"*.
#:
#: Đường B không bao giờ phải tra z tại một điểm chưa biết: z chỉ vào cuộc đúng một lần, lúc tính
#: `D_i = S_i + d_i` với `S_i` là landmark ĐÃ BIẾT. Phần chưa biết BIẾN MẤT khỏi bài toán chứ
#: không được xấp xỉ. Toạ độ trọng tâm bất biến qua affine, nên rasterize tam giác ĐÍCH rồi ghi
#: `λ₀Sₐ + λ₁S_b + λ₂S_c` cho ra CHÍNH `A⁻¹`, chính xác. Phần dư đo lại: 1,0e-05 px trung vị.
#:
#: ═══ HAI CÁI HỎNG PHẢI BIẾT TRƯỚC KHI BẬT, KHÔNG PHẢI SAU ═══
#:
#: ═══ TOÀN BỘ KHỐI (1)–(2) DƯỚI ĐÂY ĐÃ ĐƯỢC ĐO LẠI NGÀY 18/09/2026 (RS-04) ═══
#: Bản trước viết khi đường B còn chạy 10°/10°/10° và còn nằm sau một cái cờ mặc định TẮT. Từ
#: 04/08 cả hai điều đó đã đổi — trần hạ xuống 2,5° và cờ mặc định BẬT — nên mọi con số cũ trong
#: khối này (50,5 px · 877/791/2 249 px gấp nếp · bảng co λ ×0,50/×0,749) SAI TỪ 4 ĐẾN 8 LẦN, và
#: câu "MẶC ĐỊNH CỜ LÀ 0" mâu thuẫn thẳng với chính dòng `HEADPOSE_TAM_GIAC` ở cuối khối. Bảng
#: dưới là số đo mới, cùng đường ống, 4 ảnh (`demo_train_36/1/11/18`) × 8 cú kéo × 2 khổ = 64 ca
#: (đo 18/09, RS-04 — bàn đo nháp không còn trong kho; đường ống của ba thanh canh ở
#: `engine/tests/test_headpose_hop_dong.py`).
#:
#: (1) BIÊN ĐỘ. Đường A chạy 1,75°/1,75°/0,75°, đường B chạy 2,5°/2,5°/2,5°
#:     (`headpose.MESH_MAX_*_DEG`) và dùng chiều sâu THẬT rộng gấp 1,45–1,68 lần dải đa thức.
#:     maxΔ đường B trên `demo_train_36` @1400, kéo hết ±100: gật 12,5 px · lắc 12,2 px ·
#:     nghiêng 13,1 px; cả ba cùng lúc 23,6–25,2 px. Theo IPD: 7,06–7,57 % một trục, 13,6–14,5 %
#:     cả ba. Trên 4 ảnh × 2 khổ dải là 6,28–15,72 %IPD. Kéo hết cỡ trên ảnh mặt nghiêng vẫn
#:     mạnh hơn ảnh chính diện (lưới thật trung thực với vật lý; đa thức che chuyện đó bằng cách
#:     nén mọi khuôn mặt về một dải hẹp). Ai muốn hai đường "nhìn ngang nhau" thì hạ
#:     `MESH_MAX_*_DEG`, đừng đụng ở đây.
#:
#: (2) HÀNG RÀO `HEAD_FADE_OUT_IPD = 0.18` KHÔNG CÒN GẤP NẾP Ở TRẦN NÀY. Smoothstep có độ dốc lớn
#:     nhất `1,5/W`, nên riêng hàng rào đã thêm Jacobi cỡ `|d|·1,5/W`; quá 1 là gấp nếp. Đo lại
#:     trên `demo_train_36` ở trần 2,5°, cột cuối là `|d|viền · 1,5 / W`:
#:          gật    ±100   |d|viền 8,70–9,06 px   → 0,419–0,436   ✓ < 1
#:          lắc    ±100   |d|viền 10,19–10,26 px → 0,491–0,494   ✓ < 1
#:          nghiêng ±100  |d|viền 12,87–13,08 px → 0,620–0,630   ✓ < 1
#:          cả ba  ±100   |d|viền 23,6–25,2 px   → 1,137–1,211   ✗ vẫn > 1   ← ca DUY NHẤT còn lại
#:     Tức cái hỏng cũ (877/791/2 249 px gấp nếp) đã hết theo trần góc, KHÔNG phải theo một phép
#:     sửa: nó là hệ quả số học của việc `|d|` nhỏ đi 4 lần. Chỉ tổ hợp ba trục cùng lúc còn vượt,
#:     và ở đó đếm pixel `det(J) ≤ 0` TRƯỚC guard là 0–165 px @1400 · 0–1 307 px @3000 trên cả 64
#:     ca — nhỏ hơn hai bậc so với 2 249 px cũ.
#:     ĐỪNG nới riêng hàng rào mà giữ nguyên váy: chỗ raster hết mà rào chưa tắt thì trường rơi từ
#:     giá trị đầy về 0 trong một pixel — đúng cái vách vành váy sinh ra để dẹp. Luật váy đầy đủ
#:     (1,15 × hàng rào + quãng dời của viền, đo vuông góc) ở `SKIRT_REACH_MARGIN` và
#:     `headpose.rim_reach_ipd`.
#:
#: ═══ HỆ QUẢ ĐI QUA CẢ ĐƯỜNG ỐNG — ĐO SAU KHI ĐÃ NỐI, KHÔNG PHẢI SUY ═══
#:
#: Gấp nếp KHÔNG ra tới ảnh: `topology_guard` bắt hết, `fold_after = 0` trên cả 64 ca. Bảng co λ
#: cũ (×0,90 / ×0,80 / ×0,50 / ×0,749) KHÔNG CÒN TÁI HIỆN ĐƯỢC ở trần 2,5°: đo lại 18/09, hệ số
#: `reshape_clamp_factor` thấp nhất trên cả 64 ca là 0,99848 — 0 ca dưới 0,99, không ca nào chạm
#: ngưỡng cảnh báo 0,80, và nhánh `global_clamp_fallback` không xuất hiện lần nào. Nhánh guard thực tế:
#: `identity_guarded` 23/64 · `stationary_velocity_flow` 41/64 · `smoothed_velocity_flow` 0/64
#: (trước phép sửa váy 18/09: 13 · 44 · 7). Cổng an toàn của chính head-pose cũng không hạ góc:
#: `gate_scale` = 1,00 trên cả 64 ca, `gate_flip` = 0, `bad_area` ≤ 0,00055 (trần 0,025).
#:
#: CÒN NỢ MỘT CHỖ, ghi thẳng ra để không ai đọc bảng trên thành "đã sạch": nhánh guard được CHỌN
#: LẠI ở từng khổ render, nên xem trước (1600) và xuất (3000) có thể đi hai nhánh khác nhau, và
#: khi ấy trường lệch nhau 3,5–6,0 px tại landmark. Đo và giải thích ở
#: `tests/test_headpose_hop_dong.py`; gốc nằm ở `topology_guard` (ngoài phạm vi RS-04).
#:
#: MẶC ĐỊNH LÀ ĐƯỜNG TAM GIÁC — đường giải tích cũ là cái đã bị bác trên ảnh thật. Đặt
#: `HEADPOSE_TAM_GIAC=0` để quay về đường giải tích mà so A/B trên cùng một ảnh, cùng một góc.
HEADPOSE_TAM_GIAC = os.environ.get("HEADPOSE_TAM_GIAC", "1") == "1"

#: Váy phải RỘNG HƠN hàng rào — hệ số ở `headpose.SKIRT_IPD` (0,207 = 1,15 × 0,18). Khai lại hệ
#: số ở đây và truyền `skirt_ipd` xuống mỗi lời gọi là để hai số RÀNG vào nhau: đổi
#: `HEAD_FADE_OUT_IPD` thì váy tự theo, không phải nhớ sửa hai chỗ ở hai file. Lý do phải 1,15
#: chứ không 1,00: `_guard_distance` đo bằng `distanceTransform(DIST_L2, 3)` — XẤP XỈ Euclid, sai
#: vài phần trăm — nên váy đúng bằng hàng rào để lại một vành mỏng `fade > 0` mà raster đã bằng 0.
SKIRT_OVER_FADE = 1.15

#: Váy còn phải rộng thêm đúng QUÃNG DỜI CỦA VIỀN — số hạng mà luật 1,15 bỏ sót (đo 18/09/2026).
#:
#: Raster vẽ tam giác ĐÍCH, nên mép váy cũng dời theo cú xoay; phía bị đẩy VÀO thì mép váy đích
#: lùi vào trong hàng rào và để hở một dải `fade > 0` mà raster đã hết — cái vách mọc lại. Số đo
#: và lý do đầy đủ ở `headpose.rim_reach_ipd`.
#:
#: ĐO «pixel hàng rào còn mở mà raster không phủ», 4 ảnh (`demo_train_36/1/11/18`) × 10 cú kéo
#: ±100 (ba trục đơn hai chiều, cả ba ±, hai tổ hợp trái dấu) × 2 khổ (1400, 3000) = 80 ca:
#:      váy 0,207 cố định (trước 18/09)            80/80 ca hở · tới 31 379 px · fade trong lỗ ≤ 0,590
#:      + quãng dời viền × 1,00                    11/80 ca hở · tới  2 026 px · fade trong lỗ ≤ 0,069
#:      + bề rộng váy đo VUÔNG GÓC (`headpose._skirt_offsets`)   0/80 ca hở
#: «fade trong lỗ» là bậc của cái vách tính theo phần của |d|: 0,590 nghĩa là trường rơi từ 59 %
#: biên độ về 0 trong MỘT pixel. 11 ca còn sót ở dòng hai đều là mặt lắc sẵn (`demo_train_11`,
#: −23°) — hướng toả của váy nằm xiên so với viền, chuyện của dòng ba.
#: 1,10 chứ không 1,00 dù 1,00 đã sạch trên cả 80 ca: giữa hai đỉnh váy là DÂY CUNG, võng vào
#: trong ≤ 0,4 % bán kính với 36 đỉnh, và mẫu đo chỉ có 4 khuôn mặt. Rộng dư không đổi ảnh —
#: hàng rào vẫn tắt hẳn ở `HEAD_FADE_OUT_IPD`, còn cổng an toàn đo lại vẫn ×1,00 / 0 tam giác lật
#: / `bad_area` ≤ 0,00055 (trần 0,025) trên cả 80 ca.
SKIRT_REACH_MARGIN = 1.10


def _head_skirt_ipd(face: Face, gp: ReshapeParams) -> float:
    """Bề rộng váy NGUỒN cho cú xoay này: 1,15 × hàng rào + quãng dời của viền. Tất định theo
    (mặt, ba góc) — cả hai đã nằm trong khoá `_HEAD_RASTER_MEMO`, nên không phải thêm khoá."""
    from . import headpose
    reach = headpose.rim_reach_ipd(face, gp.head_pitch, gp.head_yaw, gp.head_roll)
    return SKIRT_OVER_FADE * HEAD_FADE_OUT_IPD + SKIRT_REACH_MARGIN * reach


#: Ô nhớ RIÊNG cho trường raster của Tư thế đầu. Vì sao không nhét vào `_GROUP_GRID_MEMO` như mọi
#: nhóm khác: ô đó gọi `put(key, fields, (1, 1))`, tức 3 ô ở MỌI khổ ảnh, và chú thích ở đó nói rõ
#: vì sao được phép — *"mỗi mục chỉ là 6 nhóm × 2 mảng 192² = 1,7 MB dù ảnh 45 MP"*. Đường B làm
#: câu đó thành SAI: hàng `headpose` mang hai mảng cỡ HỘP ở khổ ĐẦY ĐỦ, mà hộp ăn 27 % khung, nên
#: ở 45 MP một mục là 12,2 Mpx × 4 byte × 2 = 98 MB, ba ô là ~294 MB im lặng, không log nào kêu.
#: Ô riêng này `put(..., shape)` với KHỔ THẬT nên `_memo_slots` trả 1 ô ở khổ xuất và 3 ở xem
#: trước — cùng bậc RAM mà `_DISP_MEMO` đã chấp nhận, và cùng khuôn với `_HEAD_FADE_MEMO`.
_HEAD_RASTER_MEMO = _Slots()


def _headpose_raster_field(shape: tuple[int, int], face: Face, gp: ReshapeParams,
                           box: tuple[int, int, int, int]):
    """
    Trường dịch chuyển NGHỊCH của cú xoay đầu, dựng ở KHỔ ĐẦY ĐỦ bằng rasterize tam giác đích.

    Trả `(dx, dy, gate)` cỡ hộp — hoặc `None` khi ba thanh bằng 0 / hộp rỗng. `gate` là hồ sơ
    `headpose.LAST_GATE` của chính cú chạy này, cất KÈM trong ô nhớ chứ không đọc lại từ biến toàn
    cục: một khung trúng ô nhớ thì `LAST_GATE` còn của cú chạy KHÁC, và metadata sẽ nói dối.

    ═══ VÌ SAO TÍNH Ở KHỔ ĐẦY ĐỦ CHỨ KHÔNG Ở LƯỚI 192² NHƯ NĂM NHÓM KIA ═══
    Đo sai số tái tạo tại chính landmark (khung 934×1400, IPD 173) khi rasterize ở lưới thô rồi
    `INTER_CUBIC` lên khổ ảnh:
         lưới 192²  p95 1,286 px    lưới 384²  p95 1,312 px
         lưới 768²  p95 1,241 px    khổ NATIVE p95 0,120 px
    p95 ĐỨNG YÊN ở 1,24–1,31 px cho MỌI lưới thô rồi sụp mười lần ở khổ native — không phải "thô
    hơn thì tệ dần". Trường của phép xoay liên tục BẬC 0 chứ không bậc 1 ở cạnh tam giác, mà nhân
    bicubic đọc 4×4 ô ngang qua cạnh thì làm trơn mất đúng cái gãy mà mắt/mũi/miệng cần. Ở 45 MP
    một ô lưới 192² là 28 px còn khe mi cao chừng 0,10 IPD ≈ 60 px: cả con mắt gói trong 2 ô lưới.
    Đi lưới thô là bán lại đúng thứ vừa mua.

    ═══ GIÁ TIỀN — VÀ PHẢI NÓI CẢ PHẦN KHÔNG NẰM Ở ĐÂY ═══

    Riêng hàm này, đo `demo_train_36` trên M1 Pro (hộp ăn 40–41 % khung ở mọi khổ vì nó là oval +
    0,207 IPD, tỉ lệ với MẶT chứ không với ảnh):
         934×1400  hộp 0,53 Mpx   36,9 ms       2001×3000  hộp 2,42 Mpx   61,2 ms
    Chi phí BỊ CHẶN DƯỚI bởi vòng lặp Python trên 976 tam giác (~22 ms ở BẤT KỲ khổ nào), nên hạ
    khổ ở xem trước chỉ tiết kiệm chừng 15 ms mà đổi p95 từ 0,12 px lên 1,29 px — món lỗ. Và
    rasterize Ở KHỔ NATIVE TRÊN CẢ HAI ĐƯỜNG: xem-trước khác xuất-ra là đúng thứ
    `topology_guard`/`GUARD_PX` cả kho đang chống.

    NHƯNG KHUNG KHÔNG CHỈ ĐẮT THÊM 37 ms, VÀ ĐÂY LÀ SỐ THẬT (`warp` trọn gói, ô nhớ đã xoá,
    `demo_train_36`, thanh Trái/Phải +100 · cả ba +100):
         934×1400    A  34,4 / 48,8 ms      B  147,3 / 428,0 ms
         2001×3000   A  96,3 / 202,4 ms     B  283,8 / 756,3 ms
    Phần dôi ra NGOÀI 37 ms là hệ quả của biên độ gấp ba, không phải của phép rasterize:
      · `_occlusion_keep` chạy vòng kín 4 lượt thay vì 1 (`converged: False`, L nới 0,06 → 0,199
        IPD) — mỗi lượt là hai phép nhân cỡ khung + một `jacobian_det` ở lưới 900;
      · `topology_guard` rời `identity_guarded` sang `smoothed_velocity_flow` — đường vá đắt nhất.
    Cả hai đều bắt nguồn từ cùng một chỗ: hàng rào 0,18 IPD gấp nếp dưới |d| mới. Xem
    `HEADPOSE_TAM_GIAC` mục (2).

    Hộp truyền xuống là hộp CHUNG của `_fade_field`, không phải hộp riêng: hai hộp lệch nhau là
    hai nhánh chỉ số trôi khỏi nhau (cùng lý do đã ghi ở `_head_fade_field`).
    """
    y0, y1, x0, x1 = box
    from . import headpose
    # Khoá mang MỌI hằng mà bề rộng váy phụ thuộc vào — không chỉ hai hằng của luật cũ. Nếu thiếu
    # một hằng thì lật hằng ấy giữa tiến trình (đúng việc mà một phép A/B phải làm) sẽ nhận lại ô
    # nhớ CŨ và tưởng là «không đổi gì»: một câu trả lời sai mà im lặng. Sửa 18/09/2026 — luật váy
    # mới thêm `SKIRT_REACH_MARGIN` (ở đây) và `headpose.SKIRT_OBLIQUE_MAX` (bề rộng đo vuông góc),
    # cả hai lúc thêm vào đều KHÔNG có trong khoá, trong khi hai hằng cùng loại đã đứng sẵn đó từ
    # đầu đúng vì lý do này.
    key = ((int(shape[0]), int(shape[1])), _face_sig(face),
           (float(gp.head_pitch), float(gp.head_yaw), float(gp.head_roll)),
           box, HEAD_FADE_OUT_IPD, SKIRT_OVER_FADE,
           SKIRT_REACH_MARGIN, headpose.SKIRT_OBLIQUE_MAX)
    hit = _HEAD_RASTER_MEMO.get(key)
    if hit is not None:
        return hit
    out = headpose.render_inverse(
        face, gp.head_pitch, gp.head_yaw, gp.head_roll, shape,
        box=(x0, y0, x1, y1),                       # `render_inverse` khai hộp (x0,y0,x1,y1)
        skirt_ipd=_head_skirt_ipd(face, gp),
    )
    if out is None:
        return None
    mx, my = out[0], out[1]
    # `render_inverse` trả toạ độ TUYỆT ĐỐI với ánh xạ ĐỒNG NHẤT ngoài vùng phủ; nhóm này phải nộp
    # ĐỘ LỆCH. Trừ đúng lưới toạ độ `np.arange` float32 mà `warp` dùng (dòng `ix`/`iy`) nên ngoài
    # vùng phủ hiệu bằng ĐÚNG 0.0 — không phải "gần 0", và hợp đồng "ngoài hộp là đồng nhất" của
    # `_grouped_protected_displacement` còn nguyên vẹn chứ không thành xấp xỉ.
    dx = mx - np.arange(x0, x1, dtype=np.float32)[None, :]
    dy = my - np.arange(y0, y1, dtype=np.float32)[:, None]
    dx.flags.writeable = False
    dy.flags.writeable = False
    val = (dx, dy, dict(headpose.LAST_GATE))
    _HEAD_RASTER_MEMO.put(key, val, shape)
    return val


#: ═══════════════════════════════════════════════════════════════════════════════════════════════
#: ĐUÔI TRƯỜNG — NỐI DÀI DỊCH CHUYỂN RA NGOÀI ĐẦU THAY VÌ ĐỂ NÓ CHẾT ĐỘT NGỘT
#: ═══════════════════════════════════════════════════════════════════════════════════════════════
#:
#: BỆNH ĐÃ ĐO (demo_train_7 @1400, IPD 290; face/temple/cheekbone ±−100, jaw −40, jaw_length +12).
#: Dịch chuyển trung bình theo khoảng cách RA NGOÀI vòng oval:
#:      0–20 px 11,18 · 20–40 11,90 · 40–60 8,74 · 60–90 5,58 · 90–120 2,94
#:      120–160 0,77 · 160–220 0,02 · 220 px trở ra 0,00
#: Trường TỰ CHẾT ở ~160 px. Một sợi tóc rộng 15 px vắt ngang vùng đó bị xé 3–7 px giữa hai mép
#: của CHÍNH NÓ — mắt đọc ra là «tóc nhân đôi, như có một lớp layer bên dưới giữ lại». Đó chính
#: là ảnh chụp màn hình Đại ca gửi 04/08.
#:
#: NỚI `warp_fade_out` MỘT MÌNH KHÔNG CHỮA ĐƯỢC — đã đo 0,75 / 1,5 / 2,2 / 3,0 IPD, mọi con số
#: trong bảng trên TRÙNG KHÍT tới ba chữ số. Lý do đơn giản: trường đã bằng 0 từ 160 px, nới hàng
#: rào chỉ nhân thêm số 0. Cái chết nằm trong CHÍNH nghiệm MLS (điểm neo khung ghim trường về 0),
#: không nằm ở hàng rào.
#:
#: CÁCH CHỮA: nội suy ĐIỀU HOÀ. Giữ nguyên trường ở LÕI (trong oval + vành hẹp — nơi mọi lớp bảo
#: vệ, mọi mặt nạ vật cầm, mọi phép rigid mống mắt đã làm việc), rồi lặp {làm mờ Gauss → áp lại
#: giá trị lõi}. Nghiệm của phép lặp đó là hàm điều hoà tắt dần theo log — đuôi rất dài và trơn,
#: đúng thứ Evoto có. Nhân đuôi với một hàng rào RIÊNG, rộng hơn nhiều, để trường vẫn về ĐÚNG 0
#: ở xa (nền không trôi cả mảng).
#:
#: TẠI SAO KHUẾCH TÁN Ở LƯỚI THÔ: đuôi là phần TRƠN NHẤT của trường (độ dốc đo được ~0,003/px).
#: Giải nó ở khổ thật là trả tiền cho độ phân giải không ai đọc được — ở 45 MP là hàng chục lần
#: làm mờ trên mảng 179 MB. Lưới thô neo theo KHUNG (giống hệt lưới MLS) nên xem-trước và xuất-ra
#: vẫn cùng một hình học, và mọi bán kính khai theo IPD nên bất biến độ phân giải giữ nguyên.
#:
#: KHÔNG đổi mặc định trong `tuning.py` — các núm ở đó thuộc quyền file khác, và `warp_fade_out`
#: vẫn phải giữ nghĩa cũ (hàng rào của phần LÕI). Đuôi có hàng rào riêng khai ngay dưới đây.

#: Cạnh dài lưới thô khuếch tán. 160 ô trên khung 1400 px = một ô 8,8 px; vành tin cậy (0,45 IPD
#: = 131 px) còn 15 ô — đủ để đuôi khởi hành từ đúng HÌNH DÁNG của đầu chứ không từ một hình
#: tròn. Đo 128 ↔ 160 ô: p99 |∇W| ở vành 60–90 px ngoài viền da 0,198 ↔ 0,188, chi phí chênh
#: dưới mức nhiễu (lưới 160×107 float32 = 68 KB) — lấy 160.
TAIL_GRID = 160

#: Vành TIN CẬY TUYỆT ĐỐI: trong đó nghiệm khuếch tán bị ép bằng ĐÚNG trường gốc, nên phần cộng
#: thêm bằng 0 và trong vòng oval không một bit nào đổi.
#:
#: 0,04 IPD nghe rất hẹp — CÓ CHỦ Ý, và đây là chỗ dễ chỉnh sai nhất của cả khối này. Vành rộng
#: KHÔNG bảo vệ được gì thêm: trường gốc TỰ CHẾT ở 160 px, nên vành rộng chỉ có nghĩa là «lấy một
#: giá trị đang chết làm điều kiện biên», và đuôi mọc ra từ đó cũng chết theo. Đo trên
#: demo_train_7, p99 |∇W| ngoài viền da ở vành 60–90 px:
#:      TRƯỚC 0,338 · vành 0,22 IPD → 0,377 (TỆ HƠN) · 0,08 → 0,274 · 0,04 → 0,188
#: Cái giữ cho vùng lõi không bị đụng KHÔNG phải bề rộng vành này, mà là `TAIL_BLEND_IPD` bên
#: dưới: trong suốt vành pha nghiệm vẫn BÁM trường gốc theo trọng số, chỉ nhả dần khi trường gốc
#: đã hết chuyện để nói.
TAIL_KEEP_IPD = 0.04
#: Hết vành pha — từ đây ra nghiệm khuếch tán cầm lái hoàn toàn. 0,45 IPD = 131 px: trùm cả mép
#: da THẬT (đo trên demo_train_7: viền `contour.face_boundary` nằm cách vòng oval trung bình
#: 22 px, p95 119 px, xa nhất 133 px — vòng oval của mesh thụt vào trong silhouette, xem
#: `anatomy._outline_projection`), và ở đó trường gốc còn 0,77 px trung bình, tức đã chết.
TAIL_BLEND_IPD = 0.45

#: Hàng rào RIÊNG của đuôi: 1,0 tới `TAIL_FADE_IN_IPD`, smoothstep về 0 ở `TAIL_FADE_OUT_IPD`.
#: KHÔNG đụng `warp_fade_out` của `tuning.py` — núm đó vẫn giữ nghĩa cũ (hàng rào của phần LÕI),
#: và nới một mình nó đã đo là VÔ TÁC DỤNG (0,75 / 1,5 / 2,2 / 3,0 IPD cho số đo trùng khít).
#: 1,90 IPD = 551 px ở IPD 290 — trùm cả mái tóc lẫn bàn tay đưa lên mặt, và vẫn chừa một vành
#: nền ĐỨNG YÊN TUYỆT ĐỐI ở rìa khung. Nới thêm nữa là bắt đầu kéo trôi cả phông.
TAIL_FADE_IN_IPD = 0.55
TAIL_FADE_OUT_IPD = 1.90

# HEAD_TAIL_FADE_* ĐÃ XOÁ 04/08/2026 — đừng dựng lại.
#
# Chúng từng đứng ở đây (0,50 / 1,20 IPD) làm hàng rào đuôi riêng cho Tư thế đầu, rút từ 1,90
# xuống để "thu tầm với". Bản đồ nhiệt dựng từ hai video Đại ca quay hôm đó nói thẳng là chưa
# đủ: ở 1,20 IPD vệt nóng vẫn trùm trọn mái tóc, chạy xuống vai và ra cổ áo, trong khi Evoto
# dừng ĐÚNG ở viền oval. Cắt ngắn một cái đuôi không sửa được việc nó không nên có mặt.
#
# Nay nhóm này không đi qua đuôi nữa (xem `_grouped_protected_displacement`), và việc chặn phạm
# vi thuộc về `HEAD_FADE_OUT_IPD` — một hàng rào NHÂN TRƠN bám sát viền oval.

#: Một lượt khuếch tán và số lượt. Tầm với của phép lặp ≈ √lượt × σ = √24 × 0,25 IPD = 1,22 IPD
#: = 356 px @IPD 290; hàng rào 1,90 IPD kéo nốt phần còn lại nên đuôi trải quá 500 px. σ khai
#: theo IPD (không theo ô lưới) vì mọi bán kính của engine đều neo vào MẶT, không vào khung —
#: có thế preview 1600 và export 45 MP mới cùng một hình dáng đuôi.
#:
#: σ NHỎ + NHIỀU LƯỢT gần nghiệm điều hoà thật hơn σ lớn + ít lượt, và nghiệm càng thật thì
#: càng trơn. Đo p99 |∇W| ở vành 60–90 px ngoài viền da: σ0,35×18 lượt → 0,253 · σ0,25×24 →
#: 0,188 · σ0,18×36 → 0,191 (đã bão hoà, không đáng trả thêm 12 lượt).
TAIL_SIGMA_IPD = 0.25
TAIL_ITERS = 24

_TAIL_MEMO = _Slots()

#: ═══ BẢN 8 (26/09, Q1/E4): ĐUÔI BÁM CHỦ THỂ, KHÔNG BÁM PHÔNG ════════════════════════════════════
#:
#: BỆNH ĐO ĐƯỢC (corpus 446 ảnh, bản 7): 42/48 vi phạm cổng thiết kế là `bg_peak_ipd` của nhóm viền.
#: Dò pixel đỉnh (6 ảnh calibration × 4 thanh): gỡ riêng
#: đuôi thì đỉnh nền 1,9–7,8 → 0,0–1,9 %IPD, tức CHÍNH đuôi này kéo phông. Và nó kéo phông THẬT, xa
#: chủ thể: `ffhq_04686` `face_width_l` — nền cách mép tóc/da 0,45–0,7 IPD vẫn dịch 6,5 %IPD
#: (≈ 17 px ở khổ 1024), cả mảng tường cam bên phải đầu trôi theo. Đuôi sinh ra cho TÓC và TAY (xem
#: khối trên); điều hoà thuần thì nó không phân biệt tóc với phông.
#:
#: CÁCH CHỮA: nhân phần bù của đuôi với một hàng rào đo từ MÉP CHỦ THỂ (da + tóc theo phân vùng —
#: `protect.subject_distance`), không từ oval: 1 trong chủ thể, smoothstep về 0 ở `protect.BG_FADE_IN`
#: (0,45 IPD) ngoài mép. Tóc và bàn tay (chủ thể / vật cầm vốn là điều kiện biên) đi theo NGUYÊN
#: như bản 7; dải nền 0,45 IPD sát mép vẫn lấp chỗ mặt thu; phông xa đứng yên. Độ dốc hàng rào
#: 1,5/0,45 IPD × |d| ≤ 0,13 IPD ⇒ số hạng gấp ≤ 0,44 < 1. Face Size bản 5 có đỡ riêng — không đụng.
#: Công thức 1–7 KHÔNG đi đường này (cờ `tail_subject`), trùng bit như cũ.
_TAIL_SUBJECT_MEMO = _Slots()


def _tail_subject_fence(shape: tuple[int, int], face: Face, t: EngineTuning, mc: MaskCache,
                        gh: int, gw: int) -> np.ndarray | None:
    """Hàng rào nền của đuôi bản 8 ở LƯỚI THÔ `(gh, gw)`; None = không có phân vùng (lùi về bản 7).

    Chỉ phụ thuộc ẢNH + MẶT ⇒ nhớ cho cả cú kéo (khoá gồm chữ ký nội dung `mc`)."""
    key = ((int(shape[0]), int(shape[1])), _face_sig(face), _mask_sig(mc),
           gh, gw, protect.BG_FADE_IN)
    hit = _TAIL_SUBJECT_MEMO.get(key)
    if hit is not None:
        return hit[0]
    try:
        d = protect.subject_distance((gh, gw), face, mc, t)
    except Exception:
        d = None
    fence = None
    if d is not None:
        u = np.clip(d / protect.BG_FADE_IN, 0.0, 1.0)
        fence = (1.0 - u * u * (3 - 2 * u)).astype(np.float32)
        fence.flags.writeable = False
    _TAIL_SUBJECT_MEMO.put(key, (fence,), (1, 1), slots=4)
    return fence


def _tail_geometry(shape: tuple[int, int], face: Face,
                   fade_in: float = TAIL_FADE_IN_IPD,
                   fade_out: float = TAIL_FADE_OUT_IPD,
                   ) -> tuple[np.ndarray, np.ndarray, float] | None:
    """
    Hình học của đuôi ở LƯỚI THÔ: `(blend, fade, sigma_ô)`. `None` khi mặt nằm ngoài khung.

    · `blend` = quyền TỰ DO của nghiệm khuếch tán: 0 trong vành tin cậy (nghiệm bị ép bằng đúng
      trường gốc), 1 từ `TAIL_BLEND_IPD` ra (nghiệm điều hoà thuần). Phần bù `1 − blend` là
      trọng số bám trường gốc, nên hai vế luôn cộng đúng 1 — không chỗ nào đếm hai lần.
    · `fade` = hàng rào riêng của đuôi, bằng **đúng 0,0** từ `TAIL_FADE_OUT_IPD` trở ra.

    Chỉ phụ thuộc ẢNH + KHUÔN MẶT (không một giá trị slider nào — bất biến 9), nên nhớ được cho
    cả một cú kéo. Hai mảng 160×107 float32 ≈ 68 KB mỗi cái, rẻ hơn mọi thứ khác trong file này.
    """
    h, w = int(shape[0]), int(shape[1])
    # Sáu hằng số đi VÀO KHOÁ chứ không đứng ngoài: bench A/B đổi chúng ngay trong một tiến
    # trình, và một ô nhớ dựng theo bộ số cũ trả về lặng lẽ là cách chắc nhất để một bảng đo
    # "chứng minh" điều không có thật (§B-2 of `docs/BAY-RETOUCH.md` — khoá cache phải gồm TOÀN BỘ tham số, không phải
    # một danh sách chọn tay).
    #
    # `fade_in/fade_out` là THAM SỐ chứ không phải hằng module từ 04/08 — nhóm tư thế đầu gọi
    # hàm này với một cặp số khác. Quên đưa CHÚNG vào khoá là bẫy chết người: lượt thứ hai sẽ
    # nhận lại mảng `fade` của lượt thứ nhất, hàng rào riêng không làm gì cả, mà mọi bảng đo vẫn
    # "chứng minh" là nó đang chạy. (Từ 04/08 nhóm tư thế đầu không dùng đuôi nữa, nên hiện chỉ
    # còn một bộ số — giữ tham số vì nó rẻ và vì cái bẫy trên vẫn còn nguyên giá trị.)
    key = ((h, w), _face_sig(face), TAIL_GRID, TAIL_KEEP_IPD, TAIL_BLEND_IPD,
           float(fade_in), float(fade_out), TAIL_SIGMA_IPD)
    hit = _TAIL_MEMO.get(key)
    if hit is not None:
        return hit

    long_side = max(h, w)
    gw = max(16, int(round(w * TAIL_GRID / long_side)))
    gh = max(16, int(round(h * TAIL_GRID / long_side)))
    s = gw / max(w, 1)                                  # khung → lưới thô

    inside = np.zeros((gh, gw), np.uint8)
    cv2.fillPoly(inside, [np.round(face.oval * s).astype(np.int32)], 255)
    if not inside.any():
        return None
    ipd_g = max(float(face.ipd) * s, 1e-6)
    d = cv2.distanceTransform(255 - inside, cv2.DIST_L2, 3).astype(np.float32) / ipd_g

    def _step(a: np.ndarray, lo: float, hi: float) -> np.ndarray:
        u = np.clip((a - lo) / max(hi - lo, 1e-6), 0.0, 1.0)
        return (u * u * (3 - 2 * u)).astype(np.float32)

    blend = _step(d, TAIL_KEEP_IPD, TAIL_BLEND_IPD)
    fade = 1.0 - _step(d, float(fade_in), float(fade_out))
    blend.flags.writeable = False
    fade.flags.writeable = False
    out = (blend, fade, TAIL_SIGMA_IPD * ipd_g)
    # `slots=4` chứ không để `_memo_slots` tự tính: hàm đó trả 1 ô ở khổ xuất và 3 ở preview, mà
    # từ 04/08 MỘT khung có thể cần HAI hình học đuôi cùng lúc (hàng rào chung + hàng rào tư thế
    # đầu). Để nguyên thì hai cái đá nhau ra khỏi ô nhớ và mỗi khung trả thêm một
    # `distanceTransform`. Mảng là lưới thô 68 KB nên trần RAM theo khổ không áp dụng — cùng
    # tiền lệ với `_GROUP_ONE_MEMO`.
    _TAIL_MEMO.put(key, out, (h, w), slots=4)
    return out


def _tail_downsample(a: np.ndarray, gw: int, gh: int) -> np.ndarray:
    """
    Khung → lưới thô, có lọc chống răng cưa, bằng THÁP `pyrDown` rồi mới `INTER_AREA` chặng cuối.

    `cv2.resize(..., INTER_AREA)` thẳng từ khổ thật cũng đúng nhưng đo được **6,83 ms** một kênh
    ở 1600 px (đường area tổng quát của OpenCV không dùng SIMD cho tỉ lệ lẻ) — nhân hai kênh là
    13,7 ms, tức MỘT MÌNH nó đã ăn hết ngân sách tốc độ của cả việc này. Tháp `pyrDown` cho
    **0,63 ms** cùng kết quả tới 0,02 rms trên nhiễu trắng (trường dịch chuyển trơn hơn nhiễu
    trắng rất nhiều nên sai khác thực tế nhỏ hơn nữa). Cả hai đều là phép lọc thông thấp đúng
    đắn trước khi lấy thưa; chọn cái rẻ hơn mười lần.

    Số tầng suy từ TỈ LỆ, không gõ cứng, nên 1600 px (3 tầng) và 45 MP (5 tầng) cùng về một lưới
    và cùng một hình dáng đuôi — bất biến "xem trước khớp xuất ra" giữ nguyên.
    """
    while a.shape[1] >= 2 * gw and a.shape[0] >= 2 * gh:
        a = cv2.pyrDown(a)
    return cv2.resize(a, (gw, gh), interpolation=cv2.INTER_AREA)


def _tail_extension(total_x: np.ndarray, total_y: np.ndarray,
                    shape: tuple[int, int], box: tuple[int, int, int, int],
                    face: Face, occ: np.ndarray | None = None,
                    fade_in: float = TAIL_FADE_IN_IPD,
                    fade_out: float = TAIL_FADE_OUT_IPD,
                    subject: np.ndarray | None = None,
                    ) -> tuple[np.ndarray, np.ndarray] | None:
    """
    Phần CỘNG THÊM Ở LƯỚI THÔ để trường tắt dần trên quãng dài, hoặc `None` khi không dựng được.

    Trả `(E − F_thô)·fade` — phần BÙ, không phải cả trường. Trong vành tin cậy `E` bằng đúng
    `F_thô` nên phần bù bằng 0 và trường gốc đi qua NGUYÊN VẸN: mọi mặt nạ bảo vệ, mọi vòng kín
    vật cầm, mọi phép rigid mống mắt giữ nguyên từng bit ở nơi chúng làm việc. Ra ngoài, `F_thô`
    tiến về 0 nên phần bù tiến về chính `E`.

    `E` là ĐIỂM BẤT ĐỘNG của `E = (1−blend)·F_thô + blend·G(E)` với `G` là làm mờ Gauss — tức
    nghiệm của bài toán Laplace với điều kiện biên MỀM. Vì cả hai vế đều trơn nên `E` trơn ở mọi
    nơi, kể cả ngay tại mép vành tin cậy: KHÔNG có phép pha thứ hai nào ở khổ thật, và cũng
    không có phép `max` nào — §E-6 đã đo: max của hai trường vector là trường ĐỨT, 7 766 px gấp.

    Trả về Ở LƯỚI THÔ (68 KB) chứ không phóng sẵn: người gọi phóng thẳng vào chính mảng ánh xạ,
    nên cả hàm này không giữ một mảng cỡ khung nào quá một dòng.
    """
    geo = _tail_geometry(shape, face, fade_in, fade_out)
    if geo is None:
        return None
    blend, fade, sigma = geo
    h, w = shape
    gh, gw = blend.shape
    by0, by1, bx0, bx1 = box

    # Thu về lưới thô qua khung ĐẦY ĐỦ, không thu thẳng từ hộp: hộp lõi và lưới thô là hai phép
    # lượng tử khác nhau, ghép thẳng là lệch tới nửa ô lưới — mà nửa ô ở 45 MP là 46 px (đúng
    # cái bẫy half-pixel, §B-24 of `docs/BAY-RETOUCH.md`). Qua khung đầy đủ thì cả hai đầu dùng chung một quy ước toạ độ.
    #
    # `big` dùng lại cho kênh thứ hai và KHÔNG xoá lại: ngoài hộp nó vẫn là số 0 của `np.zeros`,
    # còn trong hộp thì lần gán sau đè trọn lần gán trước.
    big = np.zeros((h, w), np.float32)
    big[by0:by1, bx0:bx1] = total_x
    low_x = _tail_downsample(big, gw, gh)
    big[by0:by1, bx0:bx1] = total_y
    low_y = _tail_downsample(big, gw, gh)
    del big

    # ── VẬT CẦM CŨNG LÀ ĐIỀU KIỆN BIÊN, không phải một mặt nạ nhân vào sau ────────────────────
    # Đuôi sống NGOÀI hộp lõi, tức đúng chỗ bàn tay / lọ nước hoa / gọng kính nằm. Nếu để nó tự
    # do thì cả vật trôi theo mặt và gate «lõi vật đứng im 0,00 px» (Đại ca duyệt 31/07) gãy mà
    # không một dòng log nào kêu — đúng kiểu hỏng tệ nhất.
    #
    # Ghim vào ĐIỀU KIỆN BIÊN chứ không nhân `occ` vào kết quả: `low` đã bằng 0 trong lõi vật
    # (ramp sàn 0,0 tuyệt đối), nên coi lõi vật là chỗ «đã biết đáp án» làm nghiệm điều hoà tự
    # uốn quanh vật một cách TRƠN. Nhân một ramp vào sau thì thêm số hạng `(E−low)·∇occ` — đúng
    # loại vách mà cả việc này sinh ra để dẹp. Phép nhân `occ` ở dòng cuối chỉ để lõi vật bằng 0
    # TUYỆT ĐỐI chứ không phải «gần 0»: ở đó `E − low` đã ≈ 0 nên nó gần như không thêm độ dốc.
    occ_c = None
    if occ is not None:
        occ_c = np.clip(_tail_downsample(occ, gw, gh), 0.0, 1.0)
        blend = np.minimum(blend, occ_c)

    # LÀM MỜ HỘP thay cho Gauss. Ghép 24 lượt hộp là một Gauss theo định lý giới hạn trung tâm
    # (σ_tổng = √24 · σ), nên nghiệm điểm bất động không đổi — nhưng `cv2.blur` chạy bằng tổng
    # trượt, O(1) mỗi pixel bất kể bán kính: đo 24 lượt trên lưới 160×107, Gauss σ=8,3 ô mất
    # 4,21 ms còn hộp mất 0,84 ms. Bề rộng hộp suy từ σ qua phương sai (k²−1)/12 = σ².
    k = max(3, int(round(np.sqrt(12.0 * sigma * sigma + 1.0))) | 1)
    ex, ey = low_x.copy(), low_y.copy()
    keep = 1.0 - blend
    for _ in range(int(TAIL_ITERS)):
        ex = cv2.blur(ex, (k, k))
        ey = cv2.blur(ey, (k, k))
        # Kéo nghiệm về lại trường gốc theo trọng số `keep`. Đây là điều kiện biên (mềm) của phép
        # nội suy điều hoà: không có bước này thì vòng lặp chỉ là một phép làm mờ, và trường sẽ
        # NHẠT đi thay vì TRẢI ra — đúng cái bẫy làm cả ý tưởng này vô dụng nếu bỏ sót.
        ex = low_x * keep + ex * blend
        ey = low_y * keep + ey * blend

    # `E − F` chứ KHÔNG nhân thêm `blend` lần nữa. Đây là chỗ bản thử đầu tiên sai và đo được:
    # pha lần hai ở khổ thật thêm một số hạng `(E − F)·∇blend` vào độ dốc — đo trên demo_train_7,
    # p99 |∇W| ở vành 60–90 px ngoài viền da VỌT từ 0,338 lên 0,613, tức tự tay dựng lại đúng
    # cái vách mà cả việc này sinh ra để dẹp. Bản thân `E` đã là NGHIỆM ĐIỂM BẤT ĐỘNG của
    # `E = (1−blend)·low + blend·G(E)` nên nó vốn trơn và vốn bằng `low` trong lõi; hiệu của hai
    # trường trơn là một trường trơn, không cần pha thêm lần nào.
    #
    # `fade` ép đuôi về 0 tuyệt đối ở xa — từ `TAIL_FADE_OUT_IPD` trở ra mọi ô lưới bằng 0, và
    # nhân bicubic của 16 ô toàn 0 cho ra đúng 0.0, không phải xấp xỉ.
    w_out = fade if occ_c is None else fade * occ_c
    if subject is not None:
        w_out = w_out * subject            # bản 8 — xem `_tail_subject_fence`
    return ((ex - low_x) * w_out, (ey - low_y) * w_out)


def displacement(shape: tuple[int, int], face: Face, p: ReshapeParams,
                 t: EngineTuning) -> tuple[np.ndarray, np.ndarray]:
    """
    Trường dịch chuyển NGHỊCH (đích → nguồn), cỡ đầy đủ, dùng cho cv2.remap.

    TÍNH TRÊN LƯỚI THÔ RỒI NỘI SUY LÊN. MLS là O(điểm × control): ở 44.8 MP với 300 control
    point thì trực tiếp là 1.3×10¹⁰ phép — hàng phút. Trên lưới 192² chỉ còn 1.1×10⁷, và
    trường dịch chuyển vốn TRƠN nên nội suy bicubic lên full-res không mất gì nhìn thấy được.

    NGHỊCH chứ không thuận: `cv2.remap` hỏi "pixel đích này lấy màu từ đâu trong ảnh nguồn",
    nên phải chạy MLS với cặp điểm ĐẢO NGƯỢC (dst → src).
    """
    p = normalize_params(p)
    key = _disp_key(shape, face, p, t)
    hit = _DISP_MEMO.get(key)
    if hit is not None:
        return hit

    h, w = shape
    g = int(np.clip(t.mls_grid, 64, 512))

    src, dst = control_points(face, p)

    # QUY ƯỚC TOẠ ĐỘ PHẢI KHỚP VỚI `cv2.resize` Ở DƯỚI. Đây từng là lỗi nặng nhất của cả file.
    #
    # Bản trước rải lưới theo quy ước "align_corners": ô `c` nằm ở `c*(w-1)/(g-1)`, tức ô đầu ở
    # đúng pixel 0 và ô cuối ở đúng pixel w-1. Nhưng `cv2.resize` KHÔNG dùng quy ước đó — nó
    # dùng half-pixel: pixel ra `x` lấy mẫu tại `(x+0.5)*g/w - 0.5`. Hai quy ước lệch nhau nửa
    # ô lưới, và nửa ô ở đây là `w/(2g)` pixel.
    #
    # Hậu quả đo được, KHÔNG cần khuôn mặt và KHÔNG cần MLS — chỉ là hình học thuần:
    #     1067×1600  ánh xạ đồng nhất sai tới  5.24 px
    #     5464×8192  ánh xạ đồng nhất sai tới 29.76 px
    #
    # Và `warp()` chỉ thoát sớm khi MỌI slider bằng 0, nên hễ một slider rời khỏi 0 là toàn bộ
    # sai số này được bơm vào ảnh. Đo trên ảnh thật: `nose_width=1` — biến dạng thật khoảng
    # 0.4 px — làm hộp bàn tay cầm cây son dịch 10.40 px ở full res. Mọi slider đều để lại một
    # sàn ~3.4 px giống hệt nhau tới ba chữ số, vì con số đó là tính chất của phép resize chứ
    # không phải của phép warp. Đó chính là "bóp mặt mà ngón tay bị méo", và là lý do nó xảy ra
    # với TẤT CẢ các mục chứ không riêng V-Shape.
    gy, gx = np.mgrid[0:g, 0:g].astype(np.float32)
    gx = (gx + 0.5) * w / g - 0.5
    gy = (gy + 0.5) * h / g - 0.5
    grid = np.stack([gx.ravel(), gy.ravel()], axis=1)

    # ĐẢO cặp điểm — xem docstring.
    warped = mls_rigid(dst, src, grid, alpha=float(t.mls_alpha))

    # PHÓNG TRƯỜNG DỊCH CHUYỂN, KHÔNG PHÓNG TOẠ ĐỘ TUYỆT ĐỐI.
    #
    # Khớp lại quy ước half-pixel ở trên vẫn CHƯA đủ: `cv2.resize` bicubic phải ngoại suy ở sát
    # biên ảnh (OpenCV nhân bản pixel mép), nên ánh xạ đồng nhất vẫn sai 2.80 px ở proxy và
    # 16.74 px ở 45 MP. Với toạ độ tuyệt đối thì sai số đó cộng thẳng vào MỌI pixel, kể cả nơi
    # cách khuôn mặt rất xa.
    #
    # Phóng phần LỆCH rồi mới cộng vào lưới pixel chính xác thì bài toán biến mất theo kiến
    # trúc, không phải theo hiệu chỉnh: xa khuôn mặt, lệch xấp xỉ 0, nên sai số nội suy nhân
    # với 0 vẫn là 0. Ánh xạ đồng nhất trở nên ĐÚNG TUYỆT ĐỐI ở mọi độ phân giải.
    ix = np.arange(w, dtype=np.float32)[None, :]
    iy = np.arange(h, dtype=np.float32)[:, None]
    dx = cv2.resize((warped[:, 0] - grid[:, 0]).reshape(g, g), (w, h),
                    interpolation=cv2.INTER_CUBIC)
    dy = cv2.resize((warped[:, 1] - grid[:, 1]).reshape(g, g), (w, h),
                    interpolation=cv2.INTER_CUBIC)
    # ── CHẶN NỀN: suy giảm theo KHOẢNG CÁCH RA NGOÀI VIỀN MẶT ───────────────────────────
    # Bản trước dùng hình TRÒN quanh trung điểm hai mắt, và hình tròn không mô tả được khuôn
    # mặt. Đo trên bốn ảnh mẫu: viền mặt trải từ 0.69 IPD (thái dương) tới 2.01 IPD (cằm) —
    # tỉ lệ gần 3:1. Đĩa `r < 2.2` phủ diện tích gấp 2.7–2.9 lần viền mặt và lấn ra ngoài tới
    # 1.51 IPD; đĩa `r < 3.0` phủ gấp 3.3–5.3 lần.
    #
    # Vì sao điều đó hỏng đúng theo cách người dùng gặp: bàn tay cầm cây son nằm NGAY DƯỚI CẰM,
    # tức gần tâm mặt hơn cả thái dương. Không có bán kính nào vừa chừa được bàn tay vừa giữ
    # được đường hàm — đo được: siết fade xuống 1.1→1.5 mới hạ được bàn tay về 1.27 px, nhưng
    # đồng thời cắt mất 43% biên độ hợp lệ của chính slider.
    #
    # Khoảng cách RA NGOÀI VIỀN MẶT thì không có mâu thuẫn đó: đường hàm ở khoảng cách 0, còn
    # bàn tay ở 0.23–1.57 IPD bên ngoài (trung vị 0.91). Một đại lượng, hai thứ tách hẳn nhau.
    #
    # `distanceTransform` tốn 5.9 ms ở proxy và 178 ms ở 45 MP — không đáng kể so với 300 ms
    # của chính phép MLS, và nó chỉ phụ thuộc ẢNH + KHUÔN MẶT nên không chạy lại khi kéo slider.
    #
    # NGOÀI HỘP `k > 0` THÌ `ix + dx·k` RÚT GỌN ĐÚNG BẰNG `ix` — `k` ở đó bằng đúng 0.0 và
    # `x + 0.0 == x` cho mọi số thực hữu hạn. Nên chỉ tô ánh xạ đồng nhất một lần rồi cộng phần
    # lệch TRONG hộp. Kết quả trùng khít từng bit với bản cũ; xem `_fade_field`.
    k, (by0, by1, bx0, bx1) = _fade_field((h, w), face, t)

    mx = np.empty((h, w), np.float32)
    my = np.empty((h, w), np.float32)
    mx[:] = ix
    my[:] = iy
    mx[by0:by1, bx0:bx1] += dx[by0:by1, bx0:bx1] * k
    my[by0:by1, bx0:bx1] += dy[by0:by1, bx0:bx1] * k
    out = (mx, my)

    # CHỈ ĐỌC. Người gọi duy nhất hiện nay (`warp`) tạo mảng mới chứ không ghi đè tại chỗ, nhưng
    # một người gọi tương lai ghi vào đây sẽ làm hỏng mọi khung hình sau đó theo kiểu không thể
    # truy ra. Khoá lại thì lỗi đó nổ NGAY tại dòng ghi, thay vì âm thầm.
    for a in out:
        a.flags.writeable = False
    _DISP_MEMO.put(key, out, (h, w))
    return out


_CURVE_GROUPS = frozenset({
    "outline", "face_scale", "eyes_l", "eyes_r", "eye_place", "eye_symmetry",
    "brows_l", "brows_r", "mouth", "mouth_place",
    "submental", "forehead", "feature_spacing", "symmetry",
})


def _smooth_curve_delta(delta: np.ndarray, *, closed: bool,
                        passes: int) -> np.ndarray:
    """
    Fairing dịch chuyển DỌC ĐƯỜNG CONG, trước khi tạo line handles.

    Đây khác hẳn blur ảnh/field: ta chỉ tối thiểu hoá dao động bậc hai của target giải phẫu.
    Giá trị tịnh tiến nguyên khối được giữ tuyệt đối vì kernel có tổng bằng 1. Peak của phép
    gọt cục bộ được phục hồi để không chữa zigzag bằng cách làm slider yếu đi.
    """
    raw = np.asarray(delta, np.float32)
    if len(raw) < 3 or passes <= 0:
        return raw.copy()
    out = raw.copy()
    kernel = np.array([1.0, 4.0, 6.0, 4.0, 1.0], np.float32) / 16.0
    for _ in range(passes):
        if closed:
            out = (
                np.roll(out, 2, axis=0)
                + 4.0 * np.roll(out, 1, axis=0)
                + 6.0 * out
                + 4.0 * np.roll(out, -1, axis=0)
                + np.roll(out, -2, axis=0)
            ) / 16.0
        else:
            pad = np.pad(out, ((2, 2), (0, 0)), mode="edge")
            out = np.stack([
                np.convolve(pad[:, axis], kernel, mode="valid")
                for axis in range(2)
            ], axis=1)

    # Một translation/scale đều không đổi qua fairing. Chỉ phục hồi peak khi profile thực sự
    # thay đổi dọc cung; nếu không, chia hai số gần nhau sẽ khuếch đại nhiễu float.
    spread = float(np.linalg.norm(raw - raw.mean(0), axis=1).max())
    raw_peak = float(np.linalg.norm(raw, axis=1).max())
    smooth_peak = float(np.linalg.norm(out, axis=1).max())
    if spread > 1e-5 and raw_peak > 1e-8 and smooth_peak > 1e-8:
        out *= raw_peak / smooth_peak
    return out.astype(np.float32)


def _curve_delta_uv(face: Face, p: ReshapeParams,
                    ids: tuple[int, ...], rim: bool = False) -> np.ndarray:
    """Cộng target authoritative của mọi slider đang bật tại các đỉnh của MỘT curve.
    `rim` = `anatomy.field(rim_plateau=…)` của công thức bản 8 — xem `_group_grid_fields`."""
    uv = anatomy.canonical(face)
    nrm = anatomy.oval_normals(uv)
    pos = {int(k): i for i, k in enumerate(ids)}
    out = np.zeros((len(ids), 2), np.float32)

    for key, sp in anatomy.SPEC.items():
        value = float(getattr(p, key, 0.0) or 0.0)
        if value == 0.0:
            continue
        if sp.mode != "global":
            moving, delta = anatomy.field(face, key, value, uv=uv, nrm_map=nrm, rim_plateau=rim)
            for j, landmark_id in enumerate(moving):
                at = pos.get(int(landmark_id))
                if at is not None:
                    out[at] += delta[j]
            continue

        if key == "face_size":
            amount = float(np.clip(value, -100.0, 100.0)) / 100.0 * sp.max_disp
            centre = uv[list(anatomy.OVAL_ORDER)].mean(0)
            out += (uv[list(ids)] - centre) * amount
        elif key == "feature_spacing":
            selected = np.asarray(sp.moving_landmarks, np.int32)
            centre = uv[selected].mean(0)
            amount = float(np.clip(value, -100.0, 100.0)) / 100.0 * sp.max_disp
            for landmark_id, at in pos.items():
                if landmark_id in sp.moving_landmarks:
                    out[at] += (uv[landmark_id] - centre) * amount
        elif key == "symmetrize":
            amount = float(np.clip(value, 0.0, 100.0)) / 100.0 * sp.max_disp
            for landmark_id, at in pos.items():
                partner = int(anatomy.MIRROR[landmark_id])
                mirrored = uv[partner] * np.array([-1.0, 1.0], np.float32)
                out[at] += (mirrored - uv[landmark_id]) * amount
    return out


def _curve_delta_for_group(face: Face, p: ReshapeParams, name: str,
                           ids: tuple[int, ...], rim: bool = False) -> np.ndarray:
    """
    Target của một đường trong solver group.

    Iris là ngoại lệ có chủ ý:

    * `eyes`: vòng iris là line đứng yên. Solver tự chuyển động mí quanh một đường tròn cứng,
      thay cho việc nhân mask 0 sau MLS — cách cũ tạo một vùng chuyển tiếp rộng che gần hết mí.
    * `eye_place`: iris đi cùng tịnh tiến trung bình của vòng mí cùng bên. Bốn thanh DỜI CHỖ
      (`eye_distance_l/_r` ngang, `eye_position_l/_r` dọc) vì vậy dời cả con mắt như một khối,
      không còn kéo mí khỏi con ngươi. Đây là lý do chúng phải nằm ở xô `eye_place` chứ không
      phải `eyes_l/eyes_r` — xem `_group_params`.
    """
    if name == "eye_symmetry":
        return _eye_symmetry_curve_delta(face, p, ids)
    if name == "feature_spacing":
        return _feature_spacing_curve_delta(face, p, ids)
    if name == "symmetry":
        return _symmetry_curve_delta(face, p, ids)

    raw = _curve_delta_uv(face, p, ids, rim)
    if name != "eye_place":
        return raw

    key = tuple(ids)
    if key == tuple(anatomy.IRIS_RING_L):
        eye = tuple(anatomy.EYE_RING_L)
    elif key == tuple(anatomy.IRIS_RING_R):
        eye = tuple(anatomy.EYE_RING_R)
    else:
        return raw
    shift = _curve_delta_uv(face, p, eye, rim).mean(axis=0, keepdims=True)
    return np.repeat(shift, len(ids), axis=0).astype(np.float32)


def _feature_spacing_groups() -> tuple[tuple[int, ...], ...]:
    """Cụm rigid của Feature Spacing; mắt và mày cùng bên dùng đúng một translation."""
    return (
        tuple(sorted(set(anatomy.EYE_RING_L + anatomy.IRIS_RING_L
                         + anatomy.BROW_LO_L + anatomy.BROW_UP_L))),
        tuple(sorted(set(anatomy.EYE_RING_R + anatomy.IRIS_RING_R
                         + anatomy.BROW_LO_R + anatomy.BROW_UP_R2))),
        tuple(sorted(set(anatomy.NOSE_SPINE + anatomy.ALA_RIM_L + anatomy.ALA_RIM_R))),
        _mouth_outer_ids(),
    )


def _feature_spacing_curve_delta(face: Face, p: ReshapeParams,
                                 ids: tuple[int, ...]) -> np.ndarray:
    """
    Dịch MỖI BỘ PHẬN như một khối quanh tâm layout.

    Công thức cũ nhân từng landmark với `(point-centre)`, tức Feature *Spacing* đồng thời bóp
    méo chính mắt/mũi/môi. Ở đây mọi điểm trong cùng feature nhận đúng một vector.
    """
    uv = anatomy.canonical(face)
    groups = _feature_spacing_groups()
    centres = np.stack([uv[list(group)].mean(0) for group in groups])
    layout_centre = centres.mean(0)
    wanted = set(int(i) for i in ids)
    group_index = max(
        range(len(groups)),
        key=lambda j: len(wanted.intersection(groups[j])),
    )
    value = safe_value("feature_spacing", float(p.feature_spacing or 0.0))
    amount = value / 100.0 * anatomy.SPEC["feature_spacing"].max_disp
    shift = (centres[group_index] - layout_centre) * amount
    return np.repeat(shift[None], len(ids), axis=0).astype(np.float32)


def _symmetry_curve_delta(face: Face, p: ReshapeParams,
                          ids: tuple[int, ...]) -> np.ndarray:
    """Residual đối xứng theo curve; feature một bên chỉ translation nên không bị méo."""
    uv = anatomy.canonical(face)
    idx = np.asarray(ids, np.int32)
    partner = anatomy.MIRROR[idx]
    mirrored = uv[partner] * np.array([-1.0, 1.0], np.float32)
    residual = mirrored - uv[idx]

    value = safe_value("symmetrize", float(p.symmetrize or 0.0))
    blend = (
        value / 100.0
        * anatomy.SPEC["symmetrize"].max_disp
        * anatomy.symmetry_pose_factor(float(getattr(face, "yaw", 0.0) or 0.0))
    )

    # Mắt/mày là những curve một bên: dùng translation trung bình để giữ nguyên hình dạng.
    side_curves = {
        tuple(anatomy.EYE_RING_L), tuple(anatomy.EYE_RING_R),
        tuple(anatomy.IRIS_RING_L), tuple(anatomy.IRIS_RING_R),
        tuple(anatomy.BROW_LO_L), tuple(anatomy.BROW_LO_R),
        tuple(anatomy.BROW_UP_L), tuple(anatomy.BROW_UP_R2),
    }
    if tuple(ids) in side_curves:
        residual = np.repeat(residual.mean(0, keepdims=True), len(ids), axis=0)
    return (residual * blend).astype(np.float32)


def _eye_symmetry_curve_delta(face: Face, p: ReshapeParams,
                              ids: tuple[int, ...]) -> np.ndarray:
    """Balance paired lids, preserving iris shape and reducing perspective correction."""
    uv = anatomy.canonical(face)
    eye_for = {tuple(anatomy.EYE_RING_L): tuple(anatomy.EYE_RING_L),
               tuple(anatomy.EYE_RING_R): tuple(anatomy.EYE_RING_R),
               tuple(anatomy.IRIS_RING_L): tuple(anatomy.EYE_RING_L),
               tuple(anatomy.IRIS_RING_R): tuple(anatomy.EYE_RING_R)}
    eye = eye_for.get(tuple(ids))
    if eye is None:
        return np.zeros((len(ids), 2), np.float32)
    delta = anatomy.eye_symmetry_delta(
        uv, eye, safe_value("eye_symmetry", float(p.eye_symmetry)) / 100.
        * anatomy.symmetry_pose_factor(float(getattr(face, "yaw", 0.) or 0.)))
    if tuple(ids) != eye:
        delta = np.repeat(delta.mean(0, keepdims=True), len(ids), axis=0)
    return np.asarray(delta, np.float32)


def _spline_curve(points: np.ndarray, delta: np.ndarray, *, closed: bool,
                  subdivisions: int) -> tuple[np.ndarray, np.ndarray]:
    """
    Nội suy đường giải phẫu theo chiều dài cung thành spline C1/C2 rồi lấy mẫu đều.

    Landmark chỉ còn là knot để dựng line; MLS không còn coi từng landmark là một pin độc lập.
    """
    p = np.asarray(points, np.float32)
    d = np.asarray(delta, np.float32)
    if len(p) < 2:
        return p, p + d

    try:
        from scipy.interpolate import CubicSpline, PchipInterpolator

        if closed:
            pp = np.vstack([p, p[0]])
            dd = np.vstack([d, d[0]])
        else:
            pp, dd = p, d
        seg = np.maximum(np.linalg.norm(np.diff(pp, axis=0), axis=1), 1e-7)
        arc = np.concatenate([[0.0], np.cumsum(seg)]).astype(np.float64)
        count = (len(p) * subdivisions if closed
                 else (len(p) - 1) * subdivisions + 1)
        query = np.linspace(0.0, float(arc[-1]), count, endpoint=not closed)
        if closed:
            curve = CubicSpline(arc, pp, axis=0, bc_type="periodic")(query)
            shift = CubicSpline(arc, dd, axis=0, bc_type="periodic")(query)
        else:
            curve = PchipInterpolator(arc, pp, axis=0)(query)
            shift = PchipInterpolator(arc, dd, axis=0)(query)
        return (np.asarray(curve, np.float32),
                np.asarray(curve + shift, np.float32))
    except Exception:
        # SciPy là dependency hiện có, nhưng fallback tuyến tính vẫn giữ curve liên tục và
        # tuyệt đối không vọt lố nếu môi trường đóng gói tối giản thiếu nó.
        pieces, targets = [], []
        nseg = len(p) if closed else len(p) - 1
        for i in range(nseg):
            j = (i + 1) % len(p)
            for k in range(subdivisions):
                t = k / float(subdivisions)
                q = p[i] * (1.0 - t) + p[j] * t
                s = d[i] * (1.0 - t) + d[j] * t
                pieces.append(q)
                targets.append(q + s)
        if not closed:
            pieces.append(p[-1])
            targets.append(p[-1] + d[-1])
        return np.asarray(pieces, np.float32), np.asarray(targets, np.float32)


def _mouth_outer_ids() -> tuple[int, ...]:
    """Vòng môi ngoài: khoé trái → môi trên → khoé phải → môi dưới → về khoé trái."""
    return tuple(anatomy.LIP_UP_ARC) + tuple(reversed(anatomy.LIP_LO_ARC[1:-1]))


def _curve_definitions(name: str) -> list[tuple[tuple[int, ...], bool, int, int]]:
    """(landmark ids, closed, subdivisions, fairing passes) của từng solver group."""
    if name in ("outline", "face_scale"):
        return [(tuple(anatomy.OVAL_ORDER), True, 2, 4 if name == "outline" else 0)]
    if name == "forehead":
        upper = tuple(anatomy.OVAL_ORDER[31:] + anatomy.OVAL_ORDER[:6])
        return [
            (upper, False, 3, 3),
            (tuple(anatomy.BROW_UP_L), False, 2, 0),
            (tuple(anatomy.BROW_UP_R2), False, 2, 0),
        ]
    if name == "feature_spacing":
        return [
            (tuple(anatomy.EYE_RING_L), True, 1, 0),
            (tuple(anatomy.EYE_RING_R), True, 1, 0),
            (tuple(anatomy.BROW_LO_L), False, 1, 0),
            (tuple(anatomy.BROW_LO_R), False, 1, 0),
            (tuple(anatomy.BROW_UP_L), False, 1, 0),
            (tuple(anatomy.BROW_UP_R2), False, 1, 0),
            (tuple(anatomy.NOSE_SPINE), False, 1, 0),
            (_mouth_outer_ids(), True, 1, 0),
        ]
    if name == "symmetry":
        return [
            (tuple(anatomy.OVAL_ORDER), True, 1, 6),
            (tuple(anatomy.EYE_RING_L), True, 1, 0),
            (tuple(anatomy.EYE_RING_R), True, 1, 0),
            (tuple(anatomy.BROW_LO_L), False, 1, 0),
            (tuple(anatomy.BROW_LO_R), False, 1, 0),
            (tuple(anatomy.BROW_UP_L), False, 1, 0),
            (tuple(anatomy.BROW_UP_R2), False, 1, 0),
            (tuple(anatomy.NOSE_SPINE), False, 1, 2),
            (_mouth_outer_ids(), True, 1, 3),
        ]
    if name == "eye_symmetry":
        return [
            (tuple(anatomy.EYE_RING_L), True, 2, 0),
            (tuple(anatomy.EYE_RING_R), True, 2, 0),
            (tuple(anatomy.IRIS_RING_L), True, 2, 0),
            (tuple(anatomy.IRIS_RING_R), True, 2, 0),
            (tuple(anatomy.BROW_LO_L), False, 2, 0),
            (tuple(anatomy.BROW_LO_R), False, 2, 0),
            (tuple(anatomy.NOSE_SPINE), False, 2, 0),
            (_mouth_outer_ids(), True, 1, 0),
        ]
    if name == "eye_place":
        return [
            (tuple(anatomy.EYE_RING_L), True, 2, 0),
            (tuple(anatomy.EYE_RING_R), True, 2, 0),
            (tuple(anatomy.IRIS_RING_L), True, 2, 0),
            (tuple(anatomy.IRIS_RING_R), True, 2, 0),
            (tuple(anatomy.BROW_LO_L), False, 2, 1),
            (tuple(anatomy.BROW_LO_R), False, 2, 1),
        ]
    if name == "eyes_l":
        return [
            (tuple(anatomy.EYE_RING_L), True, 2, 2),
            (tuple(anatomy.IRIS_RING_L), True, 2, 0),
            (tuple(anatomy.BROW_LO_L), False, 2, 1),
            (tuple(anatomy.BROW_UP_L), False, 2, 1),
        ]
    if name == "eyes_r":
        return [
            (tuple(anatomy.EYE_RING_R), True, 2, 2),
            (tuple(anatomy.IRIS_RING_R), True, 2, 0),
            (tuple(anatomy.BROW_LO_R), False, 2, 1),
            (tuple(anatomy.BROW_UP_R2), False, 2, 1),
        ]
    if name == "brows_l":
        return [
            (tuple(anatomy.BROW_LO_L), False, 2, 1),
            (tuple(anatomy.BROW_UP_L), False, 2, 1),
            (tuple(anatomy.EYE_RING_L), True, 2, 0),
            (tuple(anatomy.IRIS_RING_L), True, 2, 0),
        ]
    if name == "brows_r":
        return [
            (tuple(anatomy.BROW_LO_R), False, 2, 1),
            (tuple(anatomy.BROW_UP_R2), False, 2, 1),
            (tuple(anatomy.EYE_RING_R), True, 2, 0),
            (tuple(anatomy.IRIS_RING_R), True, 2, 0),
        ]
    if name in ("mouth", "mouth_place"):
        return [(_mouth_outer_ids(), True, 3, 2 if name == "mouth" else 0)]
    return []


def _outline_delta_on_curve(face: Face, p: ReshapeParams, name: str,
                            curve_uv: np.ndarray) -> np.ndarray:
    """
    Chuyển target từ oval giải phẫu sang đường silhouette ước lượng, theo cùng góc quanh mặt.

    Landmark oval vẫn là nguồn Ý NGHĨA (slider nào kéo cung nào, hướng nào). Chỉ vị trí line
    được lấy từ `contour.estimated_full`: như vậy tóc/tay che mặt không biến thành một cái hõm,
    còn đường hàm thật không bị bỏ lại chỉ vì face mesh chạy vài chục pixel bên trong da.
    """
    uv = anatomy.canonical(face)
    ids = tuple(anatomy.OVAL_ORDER)
    origin = np.asarray(face.to_canonical(
        np.asarray(face.oval, np.float32).mean(0, keepdims=True),
    )[0], np.float32)

    if name == "face_scale":
        # KHÔNG CÒN ĐƯỜNG PRODUCTION. Từ 31/07/2026 `_group_grid_fields` chặn `face_scale` lại
        # trước nhánh line-handle và giải bằng công thức đồng dạng (`_face_scale_grid`), vì MLS
        # rigid không biểu diễn được phép giãn đều — xem ghi chú ở đó. Nhánh này giữ lại để
        # dựng lại hành vi CŨ khi cần A/B, và để `_curve_definitions("face_scale")` không trở
        # thành một khai báo trỏ vào hư không.
        spec = anatomy.SPEC["face_size"]
        value = safe_value("face_size", float(getattr(p, "face_size", 0.0) or 0.0))
        amount = float(np.clip(value, -100.0, 100.0)) / 100.0 * spec.max_disp
        return ((curve_uv - origin) * amount).astype(np.float32)

    knot_delta = _curve_delta_for_group(face, p, name, ids)
    knot_uv = uv[list(ids)]
    knot_theta = np.arctan2(knot_uv[:, 1] - origin[1], knot_uv[:, 0] - origin[0])
    curve_theta = np.arctan2(curve_uv[:, 1] - origin[1], curve_uv[:, 0] - origin[0])
    order = np.argsort(knot_theta)
    a = knot_theta[order]
    d = knot_delta[order]
    a3 = np.concatenate([a - 2.0 * np.pi, a, a + 2.0 * np.pi])
    d3 = np.concatenate([d, d, d], axis=0)
    out = np.stack([
        np.interp(curve_theta, a3, d3[:, axis])
        for axis in range(2)
    ], axis=1)
    return np.asarray(out, np.float32)


def _line_handle_samples(face: Face, p: ReshapeParams, name: str,
                         outline_curve: np.ndarray | None = None, rim: bool = False
                         ) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Đổi các spline giải phẫu thành tích phân line-MLS bằng midpoint quadrature.

    Mỗi mẫu mang `mass = chiều dài đoạn`, nên thêm subdivision chỉ làm tích phân chính xác hơn,
    không biến nó thành một đám pin có tổng ảnh hưởng lớn dần.
    """
    if name == "submental":
        return _submental_line_handle_samples(face, p)

    uv = anatomy.canonical(face)
    src_samples: list[np.ndarray] = []
    dst_samples: list[np.ndarray] = []
    masses: list[np.ndarray] = []
    curve_ids: list[int] = []

    for ids, closed, subdivisions, fair_passes in _curve_definitions(name):
        curve_ids.extend(int(i) for i in ids)
        use_outline = (
            name in ("outline", "face_scale")
            and outline_curve is not None
            and len(outline_curve) >= 12
        )
        if use_outline:
            knot_uv = np.asarray(face.to_canonical(outline_curve), np.float32)
            raw = _outline_delta_on_curve(face, p, name, knot_uv)
        else:
            knot_uv = uv[list(ids)]
            raw = _curve_delta_for_group(face, p, name, ids, rim)
        fair = _smooth_curve_delta(raw, closed=closed, passes=fair_passes)
        src_uv, dst_uv = _spline_curve(
            knot_uv, fair, closed=closed, subdivisions=subdivisions,
        )
        src_px = np.asarray(face.from_canonical(src_uv), np.float32)
        dst_px = np.asarray(face.from_canonical(dst_uv), np.float32)
        nseg = len(src_px) if closed else len(src_px) - 1
        a = src_px[:nseg]
        b = np.vstack([src_px[1:], src_px[:1]])[:nseg] if closed else src_px[1:]
        c = dst_px[:nseg]
        e = np.vstack([dst_px[1:], dst_px[:1]])[:nseg] if closed else dst_px[1:]
        src_samples.append((a + b) * 0.5)
        dst_samples.append((c + e) * 0.5)
        masses.append(np.maximum(np.linalg.norm(e - c, axis=1), 1e-4))

    # Cage LINE đứng yên, không phải pin rời. Feature dùng cage sát vùng giải phẫu để field
    # không kéo cằm/mũi; outline/global dùng vòng quanh cả mặt để không rò ra nền.
    if (name in ("eye_place", "eye_symmetry", "mouth", "mouth_place", "forehead")
            or name.startswith("eyes_") or name.startswith("brows_")):
        q = uv[sorted(set(curve_ids))]
        centre = q.mean(0)
        half = (q.max(0) - q.min(0)) * 0.5
        pad = (np.array([0.30, 0.24], np.float32)
               if name.startswith("mouth") or name == "mouth"
               else np.array([0.30, 0.28], np.float32))
        radius = np.maximum(half + pad, np.array([0.34, 0.28], np.float32))
        count = 28 if name in ("mouth", "mouth_place") else 32
        angle = np.linspace(0.0, 2.0 * np.pi, count, endpoint=False)
        ring_uv = centre + np.stack(
            [np.cos(angle) * radius[0], np.sin(angle) * radius[1]], axis=1,
        ).astype(np.float32)
        ring_mass_scale = 0.75
    else:
        # Cùng phép dời tâm với `anatomy.build`: outline/face_scale có silhouette thật thì cage
        # vòng ngoài phải đồng tâm với MẶT THẬT, không phải với trung điểm hai đồng tử — mặt
        # nghiêng 29° hai tâm đó cách nhau ~0.5 IPD (xem `anatomy.ring_uv`).
        centre_uv = None
        if outline_curve is not None and len(outline_curve) >= 12:
            centre_uv = np.asarray(
                face.to_canonical(np.asarray(outline_curve, np.float32)), np.float32,
            ).mean(0)
        ring_uv = anatomy.ring_uv(32, centre=centre_uv)
        ring_mass_scale = 0.35
    ring_px = np.asarray(face.from_canonical(ring_uv), np.float32)
    ring_next = np.roll(ring_px, -1, axis=0)
    ring_mid = (ring_px + ring_next) * 0.5
    src_samples.append(ring_mid)
    dst_samples.append(ring_mid.copy())
    masses.append(np.maximum(np.linalg.norm(ring_next - ring_px, axis=1), 1e-4)
                  * ring_mass_scale)

    if name == "outline":
        for line, closed in _MAXILLA_LINES():
            a, b, m = _still_line(face, uv, line, closed=closed)
            src_samples.append(a)
            dst_samples.append(b)
            masses.append(m)

    return (np.vstack(src_samples).astype(np.float32),
            np.vstack(dst_samples).astype(np.float32),
            np.concatenate(masses).astype(np.float32))


def _MAXILLA_LINES() -> tuple[tuple[tuple[int, ...], bool], ...]:
    """
    Hai đường ĐỨNG YÊN mà nhóm `outline` phải tôn trọng: sống mũi và vòng môi ngoài.

    VÌ SAO PHẢI CÓ, VÀ VÌ SAO CHỈ Ở NHÓM `outline`
    ------------------------------------------------------------------------------------------
    Nhóm `outline` giải MLS với ĐÚNG hai ràng buộc: đường silhouette (đang dịch) và vòng neo ở
    2.2 IPD (đứng yên). Giữa hai thứ đó KHÔNG có gì cả — toàn bộ phần trong mặt do MLS tự nội
    suy. Nên hễ đáy silhouette dịch xuống thì cả tầng giữa mặt trôi theo.

    Đo được trên 5 ảnh demo, `jaw_length = 30` (silhouette dịch 0.029 IPD):

            vùng            dịch chuyển   % của silhouette
            miệng            0.0103 IPD        35%
            mũi              0.0074 IPD        25%

    Xương HÀM TRÊN không dịch khi ngành hàm dưới dài ra. Một cái mũi trôi xuống 25% quãng mà
    cằm đi là lỗi giải phẫu, không phải hiệu ứng yếu — và nó là lý do "Jaw Length ±30 đã thấy
    biến dạng": phần lớn cái người dùng thấy KHÔNG phải hàm dài ra mà là NỬA MẶT DƯỚI TRÔI
    XUỐNG, kể cả mũi và miệng.

    Mọi slider trong nhóm này (`face`, `temple`, `cheekbone`, `jaw`, `v_shape`, `face_width`,
    `jaw_length`, `chin_*`) đều đã khai đúng ý đó trong `fixed_anchors` — `A_ALA_L`, `A_MOUTH_L`,
    `A_LIPRING` có mặt ở gần hết. Nhưng `fixed_anchors` chỉ có tác dụng trên đường
    `anatomy.build`, còn nhóm này đi đường LINE HANDLE (`_CURVE_GROUPS`), nơi chỉ các đỉnh nằm
    trong `OVAL_ORDER` được giữ lại — xem `_curve_delta_uv`. Nói cách khác: ý đồ đã khai từ lâu,
    chỉ là đường production không đọc tới. Hai đường dưới đây làm nó có hiệu lực THẬT.

    KHÔNG áp cho `face_scale`: `face_size` phóng to CẢ khuôn mặt, mũi và miệng phải đi theo.
    """
    return ((tuple(anatomy.NOSE_SPINE), False),
            (_mouth_outer_ids(), True))


def _still_line(face: Face, uv: np.ndarray, ids: tuple[int, ...], *,
                closed: bool) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Line handle ĐỨNG YÊN qua một cụm landmark: (nguồn, đích ≡ nguồn, khối lượng cung)."""
    pts = np.asarray(face.from_canonical(uv[list(ids)]), np.float32)
    nxt = np.roll(pts, -1, axis=0) if closed else pts[1:]
    cur = pts if closed else pts[:-1]
    mid = (cur + nxt) * 0.5
    # Khối lượng bằng ĐÚNG chiều dài cung, không nhân hệ số giảm như vòng neo ngoài. Vòng neo
    # được hạ khối lượng vì nó ở xa và chỉ có việc chặn nền; hai đường này nằm ngay giữa vùng
    # tranh chấp và phải nói to bằng chính đường silhouette, nếu không chúng bị kéo đi.
    mass = np.maximum(np.linalg.norm(nxt - cur, axis=1), 1e-4)
    return mid, mid.copy(), mass


def _submental_curve_uv(face: Face, p: ReshapeParams
                        ) -> tuple[np.ndarray, np.ndarray]:
    """Cung dưới cằm liên tục; hai đầu đứng yên để nối C1 vào vùng cổ/hàm."""
    uv = anatomy.canonical(face)
    chin = uv[152]
    # Bề ngang suy từ hai cạnh cằm thật; clamp để ảnh pose không làm cung co thành một điểm.
    half = float(abs(uv[377, 0] - uv[148, 0]) * 0.5)
    half = float(np.clip(half, 0.30, 0.52))
    t = np.linspace(0.0, 1.0, 9, dtype=np.float32)
    profile = np.sin(np.pi * t) ** 2
    x = chin[0] + (t * 2.0 - 1.0) * half
    y = chin[1] + 0.12 + 0.08 * profile
    src = np.stack([x, y], axis=1).astype(np.float32)

    value = safe_value("double_chin", float(p.double_chin or 0.0))
    amp = value / 100.0 * anatomy.SPEC["double_chin"].max_disp
    delta = np.stack([np.zeros_like(profile), -amp * profile], axis=1)
    return src, (src + delta).astype(np.float32)


def _submental_line_handle_samples(face: Face, p: ReshapeParams
                                   ) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Line quadrature của cung dưới cằm cộng cage ellipse đứng yên quanh vùng cổ."""
    src_uv, dst_uv = _submental_curve_uv(face, p)
    src_uv, dst_uv = _spline_curve(
        src_uv, dst_uv - src_uv, closed=False, subdivisions=3,
    )
    src_px = np.asarray(face.from_canonical(src_uv), np.float32)
    dst_px = np.asarray(face.from_canonical(dst_uv), np.float32)
    src_mid = (src_px[:-1] + src_px[1:]) * 0.5
    dst_mid = (dst_px[:-1] + dst_px[1:]) * 0.5
    mass = np.maximum(np.linalg.norm(src_px[1:] - src_px[:-1], axis=1), 1e-4)

    centre = src_uv.mean(0)
    half = (src_uv.max(0) - src_uv.min(0)) * 0.5
    angle = np.linspace(0.0, 2.0 * np.pi, 28, endpoint=False)
    radius = np.maximum(half + np.array([0.18, 0.24], np.float32),
                        np.array([0.48, 0.28], np.float32))
    cage_uv = centre + np.stack(
        [np.cos(angle) * radius[0], np.sin(angle) * radius[1]], axis=1,
    ).astype(np.float32)
    cage_px = np.asarray(face.from_canonical(cage_uv), np.float32)
    cage_next = np.roll(cage_px, -1, axis=0)
    cage_mid = (cage_px + cage_next) * 0.5
    cage_mass = np.maximum(np.linalg.norm(cage_next - cage_px, axis=1), 1e-4) * 0.8
    return (
        np.vstack([src_mid, cage_mid]).astype(np.float32),
        np.vstack([dst_mid, cage_mid]).astype(np.float32),
        np.concatenate([mass, cage_mass]).astype(np.float32),
    )


def _group_params(p: ReshapeParams) -> list[tuple[str, ReshapeParams, bool]]:
    """
    Chia slider theo vùng giải phẫu trước khi giải MLS.

    Một MLS duy nhất buộc target của hàm, mắt, mũi và miệng cùng nội suy cứng trong một nghiệm.
    Từng target có thể đúng nhưng các target sát nhau, khác hướng, làm đường nối giữa chúng gợn
    như răng cưa. Chia theo vùng vẫn giữ đúng bất biến "một lần resample ảnh": chỉ FIELD được
    giải riêng rồi cộng, ảnh vẫn đi qua `cv2.remap` đúng một lần.

    `outline=True` chỉ dành cho viền hàm/cằm. Nhóm này dùng control trên chính đường viền; các
    điểm má ở bên trong không được phép tạo thêm các múi trên silhouette.
    """
    p = normalize_params(p)
    buckets: dict[str, dict[str, float]] = {
        "headpose": {},
        "outline": {}, "submental": {}, "forehead": {},
        "feature_spacing": {}, "symmetry": {}, "face_scale": {},
        "layout": {}, "eye_place": {}, "eye_symmetry": {}, "eyes_l": {}, "eyes_r": {},
        "eyeball_l": {}, "eyeball_r": {},
        "brows_l": {}, "brows_r": {}, "nose": {},
        "mouth_place": {}, "mouth": {}, "other": {},
    }
    # TƯ THẾ ĐẦU đi RIÊNG, và phải xét TRƯỚC vòng lặp dưới vì ba tham số này KHÔNG nằm trong
    # `anatomy.SPEC`: chúng không phải slider kéo một cụm landmark mà là phép xoay cả khối đầu
    # quanh trục tai (xem `headpose.py`). Nhét chúng vào SPEC để "cho đồng bộ" là sai kiểu —
    # SPEC khai vùng ảnh hưởng và biên độ theo IPD, còn ba cái này khai theo ĐỘ.
    # Danh sách lấy từ `HEADPOSE_KEYS` chứ không viết tay ở đây: đó là chỗ DUY NHẤT khai ba
    # trường này, và người đọc bên ngoài (bộ kiểm §1.1/§1.5) đọc đúng cái hằng số ấy.
    for key in HEADPOSE_KEYS:
        value = float(getattr(p, key, 0.0) or 0.0)
        if value != 0.0:
            buckets["headpose"][key] = value
    for key, sp in anatomy.SPEC.items():
        value = float(getattr(p, key, 0.0) or 0.0)
        if value == 0.0:
            continue
        if key == "face_size":
            name = "face_scale"
        # BỐN THANH DỜI CHỖ CỦA CON MẮT. Nhánh này BẮT BUỘC đứng TRƯỚC `sp.group == "eyes"` ở
        # dưới: rơi vào `eyes_l/eyes_r` là rơi vào xô mà `_curve_delta_for_group` giữ vòng iris
        # làm line handle ĐỨNG YÊN, và kết quả là mí dời đi còn con ngươi ở lại. Ở `eye_place`
        # thì iris nhận đúng tịnh tiến trung bình của vòng mí cùng bên.
        # `eye_position_*` mới nhập bọn ở đây và đó là ĐÚNG: nó khác `eye_distance_*` ở TRỤC
        # (dọc thay vì ngang), không ở phạm vi — cùng tập moving, cùng cơ chế, chỉ khác
        # `direction`. Ba thanh mắt còn lại của đợt (`eye_corner_in/out_*`) KHÔNG vào đây: chúng
        # đổi HÌNH khe mi quanh một con ngươi đứng yên, đúng nghĩa xô `eyes_*`.
        elif key == "eye_symmetry":
            name = "eye_symmetry"
        elif key in ("eye_distance_l", "eye_distance_r",
                     "eye_position_l", "eye_position_r"):
            name = "eye_place"
        # `mouth_shift` là VỊ TRÍ miệng (trục ngang), anh em với `mouth_position` (trục dọc) —
        # hai thanh tịnh tiến cả vòng môi như một khối. `mouth_tilt` và `cupid_bow` cố ý KHÔNG
        # có tên ở đây: chúng đổi hình cái miệng nên rơi vào xô `"mouth"` qua `sp.group`.
        # Hệ quả phải nói ra: ba thanh miệng mới KHÔNG được giải chung một nghiệm MLS — mỗi xô
        # giải riêng rồi CỘNG trường (`_grouped_protected_displacement`). Phép cộng giao hoán
        # nên thứ tự các xô không đổi kết quả; cái đổi là hai thanh khác xô không còn ràng buộc
        # cứng lẫn nhau trong một nghiệm, tức không sinh răng cưa ở đường nối giữa hai target.
        elif key in ("mouth_position", "mouth_shift"):
            name = "mouth_place"
        # EYEBALL SIZE RA KHỎI XÔ `eyes_*` (19/09/2026). Nó không nắn khe mi mà PHÓNG chính mống
        # mắt, và nhóm của nó tính bằng CÔNG THỨC ở khổ đầy đủ (`_eyeball_field`) chứ không giải
        # MLS trên lưới 192² — xem khối chú thích ở đó. Phải đứng TRƯỚC `sp.group == "eyes"`.
        elif key in EYEBALL_KEYS:
            name = EYEBALL_KEYS[key]
        elif key == "double_chin":
            name = "submental"
        elif key == "forehead_height":
            name = "forehead"
        elif key == "feature_spacing":
            name = "feature_spacing"
        elif key == "symmetrize":
            name = "symmetry"
        elif sp.mode == "global" or sp.group == "face_ratio":
            name = "layout"
        elif sp.group in ("face_shape", "chin"):
            name = "outline"
        elif sp.group == "eyes":
            name = "eyes_l" if key.endswith("_l") else "eyes_r"
        elif sp.group == "eyebrows":
            name = "brows_l" if key.endswith("_l") else "brows_r"
        elif sp.group == "nose":
            name = "nose"
        elif sp.group == "mouth":
            name = "mouth"
        else:
            name = "other"
        buckets[name][key] = value

    out = []
    for name in ("headpose",
                 "outline", "submental", "forehead", "feature_spacing", "symmetry",
                 "face_scale", "layout", "eye_place", "eye_symmetry",
                 "eyes_l", "eyes_r", "eyeball_l", "eyeball_r", "brows_l", "brows_r",
                 "nose", "mouth_place", "mouth", "other"):
        values = buckets[name]
        if values:
            out.append((name, dataclasses.replace(ReshapeParams(), **values),
                        name in ("outline", "face_scale")))
    return out


def _smooth_outline_controls(face: Face, p: ReshapeParams,
                             src: np.ndarray, dst: np.ndarray
                             ) -> tuple[np.ndarray, np.ndarray]:
    """
    Biến target viền rời rạc thành MỘT đường B-spline tuần hoàn rồi bỏ control má bên trong.

    Đây không phải blur displacement map. Ta sửa NGUỒN target giải phẫu trước MLS:

    * 36 landmark oval là đường silhouette có thẩm quyền;
    * hai lượt kernel B-spline `[1,4,6,4,1]/16` loại dao động một-landmark;
    * giữ lại đúng biên độ cực đại, nên không chữa zigzag bằng cách làm slider yếu đi;
    * ring/synthetic anchor vẫn giữ nguyên; dense sample và moving point nằm trong má bị bỏ.

    Đo trên ảnh người dùng với 13 slider Face chồng nhau: control 149 → 52, raw/final
    22/0 fold → 0/0, và chuỗi 5–6 múi dưới cằm còn một đầu cằm liên tục do `chin_taper`.
    """
    act = {k: float(getattr(p, k, 0.0) or 0.0) for k in anatomy.SPEC}
    cs = anatomy.control_set(act, budget=_ANATOMY_BUDGET)
    n_idx = len(cs["idx"])
    n_syn = len(cs["synth"])
    n_ring = int(cs["ring"])
    if len(src) < n_idx + n_syn + n_ring:
        return src, dst

    src_uv = anatomy.canonical(face)
    a = np.asarray(face.to_canonical(src), np.float32)
    b = np.asarray(face.to_canonical(dst), np.float32)
    delta = b - a
    order = list(anatomy.OVAL_ORDER)
    pos = {int(k): i for i, k in enumerate(cs["idx"])}
    known = np.array([k in pos for k in order], bool)
    if int(known.sum()) < 3:
        return src, dst

    seq = np.zeros((len(order), 2), np.float32)
    for i, key in enumerate(order):
        if key in pos:
            seq[i] = delta[pos[key]]

    # Nội suy tuần hoàn những oval point bị thinning bỏ, rồi làm mượt chính dãy target.
    x = np.arange(len(seq), dtype=np.float32)
    kx = x[known]
    for axis in range(2):
        ky = seq[known, axis]
        seq[:, axis] = np.interp(
            x,
            np.concatenate([kx - len(seq), kx, kx + len(seq)]),
            np.concatenate([ky, ky, ky]),
        )

    raw_peak = float(np.linalg.norm(seq, axis=1).max())
    smooth = seq
    for _ in range(2):
        smooth = (
            np.roll(smooth, 2, axis=0)
            + 4.0 * np.roll(smooth, 1, axis=0)
            + 6.0 * smooth
            + 4.0 * np.roll(smooth, -1, axis=0)
            + np.roll(smooth, -2, axis=0)
        ) / 16.0
    smooth_peak = float(np.linalg.norm(smooth, axis=1).max())
    if raw_peak > 1e-9 and smooth_peak > 1e-9:
        smooth *= raw_peak / smooth_peak

    for i, key in enumerate(order):
        j = pos.get(key)
        if j is not None:
            b[j] = a[j] + smooth[i]

    oval = set(order)
    keep = [i for i, key in enumerate(cs["idx"]) if key in oval]
    # Thứ tự `anatomy.build`: landmark → synthetic → dense → ring.
    keep.extend(range(n_idx, n_idx + n_syn))
    if n_ring:
        keep.extend(range(len(src) - n_ring, len(src)))
    keep = np.array(sorted(set(keep)), np.int32)
    return (np.asarray(src[keep], np.float32),
            np.asarray(face.from_canonical(b[keep]), np.float32))


#: Bốn mốc giải phẫu làm TÂM phóng của Face Size: gốc mũi · chân vách mũi · hai mấu bình tai.
#: Chọn bằng phép đo drift, xem docstring `_face_scale_grid`. Cả bốn đều là mốc XƯƠNG hoặc sụn,
#: không phải mốc mô mềm — đó là lý do chúng không trôi theo biểu cảm.
#: Khai bằng LIST chứ không tuple, và đó không phải chuyện phong cách: numpy hiểu `a[(i,j,k,l)]`
#: là index BỐN CHIỀU, không phải "lấy bốn hàng". Với mảng (478, 2) nó ném `IndexError` ngay —
#: may là ném chứ không im lặng trả sai.
FACE_SCALE_PIVOT = [168, 2, 234, 454]


def _face_scale_grid(face: Face, p: ReshapeParams, grid: np.ndarray) -> np.ndarray:
    """
    Trường NGHỊCH của Face Size, tính THẲNG bằng công thức — không qua MLS.

    =============================================================================================
    VÌ SAO PHẢI RA KHỎI MLS: MLS BIẾN THỂ RIGID KHÔNG BIỂU DIỄN ĐƯỢC PHÉP GIÃN ĐỀU
    =============================================================================================
    Đây là nguyên nhân của lỗi "Face Size ±30 vẫn bị zigzag hơi nhẹ" mà Đại ca báo 31/07 — và nó
    KHÔNG phải chuyện lưới thưa hay nội suy, mà là chuyện công thức.

    Nhìn lại chính công thức ở `mls_rigid`:

        f(v) = |u| · f̄/|f̄| + q*        với u = v − p*

    Vế phải giữ NGUYÊN |u|. Nghĩa là mọi điểm sau biến dạng vẫn cách trọng tâm có trọng số đúng
    khoảng cách cũ: biến thể rigid chỉ sinh ra QUAY + TỊNH TIẾN cục bộ, theo đúng thiết kế (đó
    là lý do nó được chọn — nó không kéo giãn da). Nhưng Face Size YÊU CẦU đúng thứ nó không
    làm được: nhân mọi bán kính với (1+a).

    Nghiệm số của một mục tiêu không biểu diễn được không phải là "gần đúng đều" — nó là mục tiêu
    đúng ở ngay cạnh mỗi handle và trượt dần ở giữa hai handle, tức GỢN theo đúng bước handle.
    Đo được trên 5 ảnh demo ở `face_size = 30` (độ gợn = lệch chuẩn của thành phần xuyên tâm sau
    khi bỏ 8 hài đầu, trên vòng bám viền mặt):

        · độ gợn 0.00110–0.00364 IPD, tức 4.0–10.7% biên độ của chính slider,
          so với 1.7–6.2% của một slider viền mặt cùng đường code (`jaw_l`);
        · phần dư so với phép giãn đều lý tưởng có độ gợn 0.00109–0.00328 — TRÙNG với tổng độ
          gợn tới ba chữ số. Nghĩa là gợn KHÔNG phải do đường viền ước lượng gồ ghề: nhiễu của
          chính đường viền nhân với a chỉ ra 0.00014–0.00045, bằng 11% con số quan sát;
        · và MLS còn giao THIẾU biên độ: chỉ 72% mức giãn đã yêu cầu ở sát viền.

    Phép giãn đều là một phép biến đổi affine đóng, có nghịch đảo đóng:

        thuận:  y = c + (1+a)·(x − c)
        nghịch: x = c + (y − c)/(1+a)   ⇒   d(y) = (y − c)·( 1/(1+a) − 1 )

    Viết thẳng ra thì trường TRƠN VÔ HẠN theo cấu trúc, Jacobian là hằng số 1/(1+a) nên không
    thể gấp, và biên độ đúng bằng con số đã khai. Không còn gì để tinh chỉnh.

    TÂM là trung bình BỐN MỐC GIẢI PHẪU: gốc mũi (168), chân vách mũi (2), hai mấu bình tai
    (234 / 454). Đổi từ «trọng tâm đường viền mặt» ngày 04/08 sau khi ĐO DRIFT, không phải đổi
    theo cảm tính — và kết quả đo BÁC luôn giả thuyết «pivot là chỗ hỏng».

    Cách đo: đưa từng ứng viên về KHÔNG GIAN CHUẨN (`to_canonical` khử pose, xoay và tỉ lệ), nên
    một mốc giải phẫu ổn định phải rơi vào CÙNG một toạ độ trên mọi ảnh; độ tản mát chính là
    drift. Trên 14 ảnh demo, yaw −6…+21°, pitch −1…+16°:

        trọng tâm viền (cũ)     0.0009 IPD
        tâm hộp bao viền        0.0011 IPD
        trọng tâm 468 đỉnh      0.0007 IPD
        trục tai + gốc mũi      0.0007 IPD
        BỐN MỐC GIẢI PHẪU       0.0005 IPD   ← chọn

    NÓI THẲNG: cả năm đều dưới 0,0011 IPD, tức DƯỚI 0,2 PIXEL. Pivot KHÔNG phải nguyên nhân của
    lỗi «từng vùng một tỉ lệ» — nguyên nhân nằm ở mặt nạ bảo vệ nhân vào sau (xem `keep_for` bên
    `protect.py`). Đổi sang bộ bốn mốc vì nó miễn phí và vì nó nằm đúng midface thay vì bị mật độ
    đỉnh quanh cằm kéo tụt xuống, KHÔNG phải vì nó chữa được gì.

    GIỚI HẠN CỦA PHÉP ĐO NÀY: bộ demo chỉ trải yaw tới +21°, chưa có mặt nghiêng gắt hay mặt bị
    che một bên. Kết luận «pivot vô can» chỉ chắc trong dải đó; ảnh nghiêng 45° thì hai mấu bình
    tai bắt đầu mất một bên và bộ bốn mốc có thể lệch — lúc ấy phải đo lại, đừng suy ra.

    CHẶN NỀN vẫn do `fade` ở `_grouped_protected_displacement` lo, y như mọi nhóm khác — trường
    này chỉ mô tả "nếu phóng thì phóng thế nào", không mô tả "phóng tới đâu".
    """
    spec = anatomy.SPEC["face_size"]
    value = safe_value("face_size", float(getattr(p, "face_size", 0.0) or 0.0))
    a = float(np.clip(value, -100.0, 100.0)) / 100.0 * spec.max_disp
    centre = face.pts[FACE_SCALE_PIVOT].astype(np.float32).mean(0)
    k = np.float32(1.0 / (1.0 + a) - 1.0)
    return (grid + (grid - centre[None, :]) * k).astype(np.float32)


# =================================================================================================
# EYEBALL SIZE — PHÓNG MỐNG MẮT Ở KHỔ ĐẦY ĐỦ (RS-01)
# =================================================================================================

#: Khoá → tên nhóm. Mỗi mắt một nhóm để kéo một bên KHÔNG chạm tới cửa sổ của mắt bên kia.
EYEBALL_KEYS = {"eyeball_size_l": "eyeball_l", "eyeball_size_r": "eyeball_r"}
EYEBALL_GROUPS = frozenset(EYEBALL_KEYS.values())
#: Nhãn đường giải trong `LAST_GUARD["reshape_groups"]` — nhìn metadata là biết khung này dựng
#: bằng công thức đồng dạng chứ không phải MLS.
EYEBALL_SOLVER = "dong_dang_mong_mat"

#: MINIMUM width, in IPD, of the band where the field fades to 0 inside the eyelid ring — measured
#: ALONG THE RAY from the iris centre (see `_eyeball_one`). The lid edge and everything outside the
#: eye opening stay still by construction.
#:
#: When ENLARGING, this band buys no fold safety (weights are monotonic along each ray ⇒ det ≥
#: (1 − k)² ≈ 0.81 however narrow the band). It buys TOLERANCE for eyelid-landmark error: where the
#: MediaPipe lid ring sits INSIDE the real lid opening (seen on `BCPP_03062026_L3_8`: the ring cuts
#: across the visible iris, ~4–6 px off at 1600 px), a thin band puts a scale wall between the
#: enlarged iris and the unscaled iris strip outside the ring — a dark contact-lens rim breaks into a
#: step. A wide band turns that step into a bend. The price is weaker enlargement near the lid.
#: 4 studio photos @1024, both eyes, ±100, production path — "hit/spec" = fitted scale on the VISIBLE
#: iris (disc ∩ lid ring) ÷ declared SPEC scale (worst case); "lid" = |d| interpolated ON the 16 lid
#: landmarks (worst case); amplitude +100 1.220 %IPD and det −100 ≥ 0.541 on EVERY row:
#:      band     hit/spec +100   hit/spec −100   lid
#:      0.010       0.865           0.723       0.432 px   ← lens rim breaks into a step (03062026)
#:      0.020       0.785           0.723       0.153
#:      0.030       0.715           0.716       0.074      ← chosen
#:      0.035       0.683           0.706       0.056
#:      0.045       0.623           0.671       0.035
#: The ROOT fix for photos like 03062026 is an eyelid ring more accurate than the landmarks (open
#: Retouch debt, `docs/TRANG-THAI.md` §4.2) — not a wider band.
EYEBALL_LID_FEATHER_IPD = 0.030

#: Chiều THU thì dải mi phải KÉO GIÃN lòng trắng/mống mắt sát mi, và dải quá hẹp là gấp: điều
#: kiện không gấp dọc tia là |k|·ρ·|∂W/∂ρ| < 1 + |k|W. Dải = max(tối thiểu, hệ số này · |k| ·
#: ρ_mi) cho ρ·|∂W/∂ρ| ≤ 1,5/(hệ số·|k|) ⇒ số hạng gấp ≤ 1,5/hệ số. Đo 19/09 (4 ảnh, hai mắt,
#: −100, det nhỏ nhất trong cửa sổ): hệ số 3,0 → 0,541 · hệ số 4,0 → 0,564; dải Euclid cố định
#: 0,035 IPD của bản nháp đầu → 0,378. Sàn `GUARD_MARGIN` của hàng rào tô-pô là 0,20.
EYEBALL_LID_FOLD_FACTOR = 3.0

#: Bề rộng dải tắt dần qua lòng trắng, tính theo bán kính vòng mống mắt `R`: trường là phép đồng
#: dạng TRỌN tới `R·max(1, 1+s)` rồi tắt về 0 ở thêm `0,5·R`. Rộng hơn thì khoé mắt (mô hồng)
#: bắt đầu trôi theo; hẹp hơn thì dải nén/giãn lòng trắng dốc hơn (0,4·R thua 0,5·R về det −100
#: ở mọi ảnh studio, đo 19/09 trên bản nháp đầu).
EYEBALL_SCLERA_FRAC = 0.5

#: Số tia của bảng «khoảng cách từ tâm mống mắt tới bờ mi theo góc». 720 = mỗi nửa độ; ở mống mắt
#: r ≈ 0,1 IPD cung giữa hai tia là 0,0009 IPD — dưới một pixel ở mọi khổ tới 45 MP.
EYEBALL_RAYS = 720

_EYEBALL_MEMO = _Slots()
_EYEBALL_LID_MEMO = _Slots()
_EYEBALL_GEOM_MEMO = _Slots()


def _eyeball_lid_profile(lid: np.ndarray, samples: int = 97):
    """
    Hai bờ mi dưới dạng hàm độ cao theo trục khoé-trong → khoé-ngoài, lấy mẫu dày.

    `lid` là 16 điểm của `anatomy.EYE_RING_*` THEO ĐÚNG THỨ TỰ KHAI Ở ĐÓ: [0] khoé trong,
    [0..8] bờ mi trên, [8] khoé ngoài, [8..15, 0] bờ mi dưới (bên phải là ảnh gương của bên trái
    nên thứ tự vai trò trùng khít). Nội suy PCHIP — không vọt lố giữa hai landmark, nên vòng mi
    trơn không phình ra ngoài bờ mi thật. Trả (gốc, trục u, trục v, u mẫu, v trên, v dưới).
    """
    inner = lid[0]
    outer = lid[8]
    span = float(np.linalg.norm(outer - inner))
    e = (outer - inner) / max(span, 1e-9)
    nv = np.array([-e[1], e[0]], np.float64)
    rel = lid - inner
    u = rel @ e
    v = rel @ nv
    curves = []
    lo_u, hi_u = -np.inf, np.inf
    for ids in (list(range(0, 9)), list(range(8, 16)) + [0]):
        uu, vv = u[ids], v[ids]
        order = np.argsort(uu, kind="stable")
        uu, vv = uu[order], vv[order]
        fresh = np.concatenate([[True], np.diff(uu) > 1e-9])
        uu, vv = uu[fresh], vv[fresh]
        curves.append((uu, vv))
        lo_u, hi_u = max(lo_u, float(uu[0])), min(hi_u, float(uu[-1]))
    us = np.linspace(lo_u, hi_u, samples)
    prof = []
    for uu, vv in curves:
        try:
            from scipy.interpolate import PchipInterpolator
            prof.append(np.asarray(PchipInterpolator(uu, vv)(us), np.float64))
        except Exception:
            # Thiếu SciPy thì nội suy tuyến tính vẫn liên tục và cũng không vọt lố — chỉ kém
            # trơn ở các knot.
            prof.append(np.interp(us, uu, vv))
    top = np.maximum(prof[0], prof[1])
    bot = np.minimum(prof[0], prof[1])
    return inner, e, nv, us, top, bot


def _eyeball_lid_rays(face: Face, side: str, c: np.ndarray):
    """
    Bảng (góc, khoảng cách tới bờ mi) quanh tâm `c` — hoặc `None` khi `c` KHÔNG nằm trong khe mi.

    Mỗi tia lấy giao điểm GẦN NHẤT với vòng mi trơn (PCHIP, hai bờ). `c` ngoài vòng mi (mắt nhắm,
    hoặc tâm mống mắt khuất sau mi) thì có tia không cắt vòng nào ⇒ trả `None`: không thấy tâm
    con ngươi thì «phóng con ngươi» không có nghĩa, và thanh ĐỨNG YÊN chứ không đoán.
    Chỉ phụ thuộc MẶT, không phụ thuộc giá trị thanh ⇒ tính một lần mỗi mặt, không mỗi khung kéo.
    """
    key = (_face_sig(face), side, EYEBALL_RAYS, EYEBALL_LID_FEATHER_IPD)
    hit = _EYEBALL_LID_MEMO.get(key)
    if hit is not None:
        return hit[0]
    eye = anatomy.EYE_RING_L if side == "l" else anatomy.EYE_RING_R
    out = None
    if len(eye) == 16:
        lid = face.pts[list(eye)].astype(np.float64)
        inner, e, nv, us, top, bot = _eyeball_lid_profile(lid)
        up = inner + us[:, None] * e + top[:, None] * nv
        lo = inner + us[::-1, None] * e + bot[::-1, None] * nv
        loop = np.vstack([up, lo[1:-1]])
        th = np.linspace(-np.pi, np.pi, EYEBALL_RAYS, endpoint=False)
        dirs = np.stack([np.cos(th), np.sin(th)], axis=1)
        a = loop
        seg = np.roll(loop, -1, axis=0) - a
        rel = a - c
        # c + t·dir = a + u·seg  ⇒  t·dir − u·seg = rel  (Cramer, định thức theo từng cặp tia-cạnh)
        den = dirs[:, None, 1] * seg[None, :, 0] - dirs[:, None, 0] * seg[None, :, 1]
        safe = np.where(np.abs(den) < 1e-12, np.nan, den)
        t = (rel[None, :, 1] * seg[None, :, 0] - rel[None, :, 0] * seg[None, :, 1]) / safe
        u = (dirs[:, None, 0] * rel[None, :, 1] - dirs[:, None, 1] * rel[None, :, 0]) / safe
        hitmask = (t > 0.0) & (u >= 0.0) & (u <= 1.0)
        rl = np.where(hitmask, t, np.inf).min(axis=1)
        # Ngưỡng theo IPD, không theo pixel: quyết định «tâm có trong khe mi không» phải RA CÙNG
        # MỘT ĐÁP ÁN ở khổ xem trước và khổ xuất. Tâm nằm trong dải mi thì chính tâm con ngươi đã
        # phóng không trọn — coi như khuất.
        if (np.isfinite(rl).all()
                and float(rl.min()) > EYEBALL_LID_FEATHER_IPD * max(float(face.ipd), 1e-6)):
            out = (th, rl)
    _EYEBALL_LID_MEMO.put(key, (out,), (1, 1), slots=8)
    return out


def _eyeball_geom(face: Face, key: str, value: float):
    """
    Hình học Eyeball Size của MỘT mắt, trong hệ toạ độ ẢNH NGUỒN — hoặc `None` (hệ số SPEC bằng
    0, mắt nhắm, tâm con ngươi khuất sau mi).

    Chỉ phụ thuộc (mặt, khoá, giá trị): không khổ ảnh, không trường của nhóm nào khác. Hai người
    đọc — `_eyeball_one` (thanh này đứng một mình) và `_eyeball_on_rest` (chồng lên các nhóm
    khác) — đọc CÙNG một bản, nên không có bản hình học thứ hai để trôi khỏi bản thứ nhất.
    """
    memo_key = (_face_sig(face), key, float(value), EYEBALL_LID_FEATHER_IPD,
                EYEBALL_LID_FOLD_FACTOR, EYEBALL_SCLERA_FRAC, EYEBALL_RAYS)
    hit = _EYEBALL_GEOM_MEMO.get(memo_key)
    if hit is not None:
        return hit[0]
    out = None
    # ── HỆ SỐ PHÓNG ĐỌC TỪ `anatomy.SPEC`, KHÔNG KHAI LẠI Ở ĐÂY ──────────────────────────────
    # `anatomy.field` là nơi DUY NHẤT nói vành mống mắt dời bao nhiêu ở giá trị này (nhánh
    # `radial`: Δ = (P − c)·amp/r_max — một phép phóng thuần quanh trọng tâm vòng). Khớp bình
    # phương tối thiểu một hệ số phóng lên chính cặp (P, Δ) đó thì ra ĐÚNG hệ số ấy, và ai đổi
    # `max_disp`/`min_disp` ở SPEC thì trường này theo luôn — không có hằng số thứ hai để trôi.
    uv = anatomy.canonical(face)
    idx, delta = anatomy.field(face, key, value, uv=uv)
    s = 0.0
    if len(idx) >= 3:
        P = uv[idx].astype(np.float64)
        off = P - P.mean(0)
        den = float((off * off).sum())
        if den > 1e-18:
            s = float((off * np.asarray(delta, np.float64)).sum() / den)
    side = "l" if key.endswith("_l") else "r"
    rays = None
    if abs(s) > 1e-9 and s > -0.9:
        ring = face.pts[list(idx)].astype(np.float64)
        c = ring.mean(0)                       # = from_canonical(tâm uv): canonical là đồng dạng
        rays = _eyeball_lid_rays(face, side, c)
    if rays is not None:
        th_t, rl_t = rays
        R = float(np.linalg.norm(ring - c, axis=1).max())
        rho1 = R * max(1.0, 1.0 + s)
        out = {"c": c, "s": s, "kk": s / (1.0 + s), "R": R,
               "ipd": max(float(face.ipd), 1e-6), "th": th_t, "rl": rl_t,
               "rho1": rho1, "rho2": rho1 + EYEBALL_SCLERA_FRAC * R,
               # Đĩa NGUỒN ngoài đó `W` = 0 theo dựng: `min(rho2, xa nhất tới bờ mi)`.
               "reach": min(rho1 + EYEBALL_SCLERA_FRAC * R, float(rl_t.max()))}
    _EYEBALL_GEOM_MEMO.put(memo_key, (out,), (1, 1), slots=8)
    return out


def _eyeball_eval(geo: dict, xx: np.ndarray, yy: np.ndarray):
    """
    `E(z)` — trường NGHỊCH của phép phóng mống mắt tại những điểm NGUỒN `z = (xx, yy)` bất kỳ
    (float64, không cần là lưới pixel). Trả `(dx, dy)` float32 cùng hình với `xx`.

    Ánh xạ NGHỊCH của phép phóng quanh `c`: điểm z lấy màu ở c + (z − c)/(1 + s), tức
    E(z) = −(z − c)·s/(1 + s)·W_r(ρ)·W_mi(ρ, θ) — cùng dạng với `_face_scale_grid`, nhân trọng số.
    """
    c, kk = geo["c"], geo["kk"]
    rho1, rho2 = geo["rho1"], geo["rho2"]
    ox, oy = xx - c[0], yy - c[1]
    rho = np.hypot(ox, oy)
    rl = np.interp(np.arctan2(oy, ox), geo["th"], geo["rl"], period=2.0 * np.pi)
    band = np.maximum(EYEBALL_LID_FEATHER_IPD * geo["ipd"],
                      EYEBALL_LID_FOLD_FACTOR * max(-kk, 0.0) * rl)
    q = np.clip((rl - rho) / band, 0.0, 1.0)
    wt = q * q * (3.0 - 2.0 * q)
    q = np.clip((rho2 - rho) / max(rho2 - rho1, 1e-9), 0.0, 1.0)
    wt *= q * q * (3.0 - 2.0 * q)
    return (-kk * ox * wt).astype(np.float32), (-kk * oy * wt).astype(np.float32)


def _eyeball_note(geo: dict, win: tuple[int, int, int, int]) -> dict:
    y0, y1, x0, x1 = win
    return {"scale": round(1.0 + geo["s"], 5), "iris_r_ipd": round(geo["R"] / geo["ipd"], 5),
            "window_px": int((y1 - y0) * (x1 - x0))}


def _eyeball_one(shape: tuple[int, int], face: Face, key: str, value: float):
    """
    Trường nghịch của MỘT mắt trong cửa sổ khe mi, KHI KHÔNG NHÓM NÀO KHÁC ĐANG BẬT:
    `((y0, y1, x0, x1), dx, dy, ghi_chú)`. Lúc đó ánh xạ của phần còn lại là đồng nhất, điểm
    đích TRÙNG điểm nguồn, và `E` lấy mẫu thẳng trên lưới pixel. Có nhóm khác thì xem
    `_eyeball_on_rest` — cùng `_eyeball_geom`, cùng `_eyeball_eval`, chỉ khác chỗ lấy mẫu.
    """
    memo_key = ((int(shape[0]), int(shape[1])), _face_sig(face), key, float(value),
                EYEBALL_LID_FEATHER_IPD, EYEBALL_LID_FOLD_FACTOR, EYEBALL_SCLERA_FRAC,
                EYEBALL_RAYS)
    hit = _EYEBALL_MEMO.get(memo_key)
    if hit is not None:
        return hit[0]

    out = None
    h, w = int(shape[0]), int(shape[1])
    geo = _eyeball_geom(face, key, value)
    if geo is not None:
        c, reach = geo["c"], geo["reach"]
        x0 = max(0, int(np.floor(c[0] - reach)) - 1)
        x1 = min(w, int(np.ceil(c[0] + reach)) + 2)
        y0 = max(0, int(np.floor(c[1] - reach)) - 1)
        y1 = min(h, int(np.ceil(c[1] + reach)) + 2)
        if x1 - x0 >= 2 and y1 - y0 >= 2:
            yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float64)
            dx, dy = _eyeball_eval(geo, xx, yy)
            dx.flags.writeable = False
            dy.flags.writeable = False
            out = ((y0, y1, x0, x1), dx, dy, _eyeball_note(geo, (y0, y1, x0, x1)))
    _EYEBALL_MEMO.put(memo_key, (out,), shape, slots=8 if _memo_slots(shape) > 1 else 2)
    return out


#: Số lần nới tối đa cửa sổ ĐÍCH của `_eyeball_on_rest` khi phần hỗ trợ của trường chạm mép.
#: Lần đầu đã lấy lề = |d| lớn nhất của phần còn lại trên cửa sổ nguồn; đo 19/09 (4 ảnh studio
#: @1024 × 13 thanh đi kèm × ±100 × hai mắt = 208 lần gọi): 208/208 lần lượt đầu đã đủ — vòng
#: này là lưới an toàn, không phải đường chính.
EYEBALL_REST_GROW = 6


def _eyeball_on_rest(shape: tuple[int, int], face: Face, key: str, value: float,
                     mx: np.ndarray, my: np.ndarray, box: tuple[int, int, int, int]):
    """
    Phần Eyeball Size GÓP THÊM khi các nhóm khác đang bật, đã HỢP (không cộng) với chúng:
    `((y0, y1, x0, x1), Δx, Δy, ghi_chú)` trong toạ độ ĐÍCH, hoặc `None`.

    `(mx, my)` là ánh xạ nghịch G_r của MỌI nhóm khác (lõi + đuôi + tư thế đầu), đã lắp xong VÀ
    đã qua hàng rào tô-pô (lý do rào TRƯỚC: khối Eyeball cuối `_grouped_protected_displacement`).
    Phép hợp đúng là «phóng mống mắt trên ảnh NGUỒN, rồi phần còn lại dời/biến dạng cả mắt»:

        M(y) = M_E(G_r(y)) = G_r(y) + E(G_r(y))     ⇒     Δ(y) = E(G_r(y))

    với `E` là đúng trường của `_eyeball_one` — dựng ở vị trí NGUỒN của mống mắt và bờ mi — chỉ
    lấy mẫu tại điểm nguồn mà pixel đích thật sự đọc, thay vì tại chính toạ độ pixel đích.

    VÌ SAO KHÔNG CỘNG NHƯ MỌI NHÓM KHÁC (phản biện 19/09): phép cộng đặt dải mi 0,030 IPD của `E`
    ở VỊ TRÍ NGUỒN của bờ mi, trong khi
    Face Size / Tư thế đầu / Feature Spacing / Eye Position đã dời cả con mắt 2,5–10,9 px @1024
    (0,02–0,05 IPD — rộng hơn chính dải đó). Dải cũ rơi lên bờ mi và lông mi ĐÃ DỜI: bờ mi dịch
    tới 0,0080–0,0120 IPD, tức 66–98 % biên độ của chính thanh này, và mống mắt phóng quanh một
    tâm lệch 0,18–1,34 px. Với phép hợp thì:
      · bờ mi ĐỨNG YÊN theo dựng — `E` bằng đúng 0 trên và ngoài vòng mi NGUỒN, nên mọi điểm
        đích đọc một điểm nguồn trên bờ mi vẫn đọc đúng điểm đó như khi không có thanh này;
      · tâm phóng ĐI THEO con mắt — `E(c)` = 0, nên tâm con ngươi rơi đúng chỗ phần còn lại
        đặt nó;
      · KHÔNG GẤP theo dựng — det J_M(y) = det J_E(G_r(y)) · det J_Gr(y), tích hai số dương
        (J_E có bảo đảm dọc tia ở `_eyeball_field`, G_r đã qua hàng rào tô-pô). Phép cộng
        không có bảo đảm đó.
    Mọi nhóm khác vẫn CỘNG với nhau như cũ: chúng là trường MLS trơn, sai số cộng là bậc hai
    (J·d); riêng thanh này mang một mép SẮC (dải mi) gắn vào vị trí nguồn, nên nó phải hợp.

    CỬA SỔ ĐÍCH: phần hỗ trợ của `E` là đĩa nguồn quanh `c`; ảnh ngược của nó qua G_r lệch khỏi
    đĩa đó tối đa |d_r|. Lấy lề bằng |d_r| lớn nhất trên cửa sổ nguồn, rồi nới tiếp nếu trường
    còn khác 0 trên MÉP cửa sổ (G_r là đồng phôi nên ảnh ngược của đĩa liên thông — mép sạch là
    đã trọn). Chỉ trong hộp hàng rào `box`, như đường cũ.
    """
    geo = _eyeball_geom(face, key, value)
    if geo is None:
        return None
    h, w = int(shape[0]), int(shape[1])
    by0, by1, bx0, bx1 = box
    c, reach = geo["c"], geo["reach"]
    sx0 = max(bx0, int(np.floor(c[0] - reach)) - 1)
    sx1 = min(bx1, int(np.ceil(c[0] + reach)) + 2)
    sy0 = max(by0, int(np.floor(c[1] - reach)) - 1)
    sy1 = min(by1, int(np.ceil(c[1] + reach)) + 2)
    if sx1 - sx0 < 2 or sy1 - sy0 < 2:
        return None
    rx = mx[sy0:sy1, sx0:sx1] - np.arange(sx0, sx1, dtype=np.float32)[None, :]
    ry = my[sy0:sy1, sx0:sx1] - np.arange(sy0, sy1, dtype=np.float32)[:, None]
    pad = int(np.ceil(float(np.hypot(rx, ry).max()))) + 2
    for _ in range(EYEBALL_REST_GROW):
        y0, y1 = max(by0, sy0 - pad), min(by1, sy1 + pad)
        x0, x1 = max(bx0, sx0 - pad), min(bx1, sx1 + pad)
        dx, dy = _eyeball_eval(geo, mx[y0:y1, x0:x1].astype(np.float64),
                               my[y0:y1, x0:x1].astype(np.float64))
        live = (dx != 0.0) | (dy != 0.0)
        touch = ((y0 > by0 and bool(live[0].any())) or (y1 < by1 and bool(live[-1].any()))
                 or (x0 > bx0 and bool(live[:, 0].any())) or (x1 < bx1 and bool(live[:, -1].any())))
        if not touch:
            break
        pad = 2 * pad + 2
    note = _eyeball_note(geo, (y0, y1, x0, x1))
    note["composed_over_rest"] = True
    return (y0, y1, x0, x1), dx, dy, note


def _eyeball_field(shape: tuple[int, int], face: Face, gp: ReshapeParams, *,
                   rest: tuple[np.ndarray, np.ndarray, tuple[int, int, int, int]] | None = None):
    """
    Trường NGHỊCH của Eyeball Size, dựng Ở KHỔ ĐẦY ĐỦ trong cửa sổ khe mi — không qua lưới MLS.

    Trả `{"windows": [((y0, y1, x0, x1), dx, dy), …], "note": {…}}` (toạ độ KHUNG ĐẦY ĐỦ),
    hoặc `None` khi thanh bằng 0 / mắt nhắm hẳn / cửa sổ rỗng.

    `rest=None` — thanh này đứng một mình: trường NGUỒN `E` lấy mẫu thẳng trên lưới pixel
    (`_eyeball_one`). `rest=(mx, my, box)` — ánh xạ nghịch G_r của MỌI nhóm khác, đã lắp xong và
    đã qua hàng rào tô-pô: trả phần góp Δ(y) = E(G_r(y)) trong toạ độ ĐÍCH (`_eyeball_on_rest`),
    tức phép HỢP chứ không phải phép cộng. Cùng một `E` (`_eyeball_geom` + `_eyeball_eval`) ở cả hai nhánh.

    ═══ VÌ SAO THANH NÀY PHẢI RA KHỎI LƯỚI 192² — VÀ VÌ SAO RA KHỎI LƯỚI THÔI LÀ CHƯA ĐỦ ═══
    Bộ kiểm hồi quy đỏ ở sàn sống 1,0 %IPD: `eyeball_size_l/r` chỉ còn 0,133 / 0,147 %IPD trong khi
    `anatomy.SPEC` khai 1,2. Đo 19/09 từng chặng trên 4 ảnh studio @1024 (đúng khổ bộ kiểm chạy,
    trên bản trước khi thanh ra khỏi lưới):
         điểm điều khiển MLS (trung điểm dây cung vành)   1,078 … 1,087 %IPD
         sau lưới 192² + INTER_CUBIC lên khổ ảnh          0,868 … 1,064
         sau `_protect_weights` (lớp HARD mống mắt)       0,133 … 0,186   ← con số của bộ kiểm
    Tức 82–86 % biên độ mất ở lớp HARD của `protect.keep_for` (thanh này vắng mọi rọ `IRIS_*`
    nên mống mắt bị ghim về ĐÚNG 0), còn lưới thô chỉ ăn 2–20 % — nhưng thanh này chỉ có 20 % dư
    địa trên sàn, nên RIÊNG lưới đã đủ dìm nó xuống 0,868 (BCPP_16062026, mắt trái). Hai chỗ hỏng,
    phải chữa cả hai: `protect.IRIS_SCALES` nhả lớp HARD, còn hàm này thay lưới.

    Lưới thô còn sai theo một cách mà biên độ không nói hết: mống mắt r ≈ 0,1 IPD, ở 45 MP một ô
    192² đã là 28 px, còn MLS-rigid KHÔNG biểu diễn được phép phóng đều (xem `_face_scale_grid`)
    — nó nội suy phép phóng bằng những phép dời cứng cục bộ, kẹp giữa vòng mống mắt đang dời và
    vòng mi đứng yên cách nó vài pixel. Cùng bệnh Tư thế đầu và Face Size đã phải rời lưới.

    ═══ TRƯỜNG ═══
    Với `c` = trọng tâm vòng mống mắt, `s` = hệ số phóng SPEC khai (đọc từ `anatomy.field`),
    `R` = bán kính vòng lớn nhất, ρ = |y − c|, ρ_mi(θ) = khoảng cách từ `c` tới bờ mi theo góc:

        d(y) = −(y − c) · s/(1 + s) · W_r(ρ) · W_mi(ρ, θ)

    · `W_r` = 1 tới `R·max(1, 1+s)` — trọn mống mắt SAU khi phóng — rồi smoothstep về 0 qua
      `EYEBALL_SCLERA_FRAC·R` lòng trắng. Trong vùng `W = 1` đây là phép đồng dạng CHÍNH XÁC:
      vành mống mắt tới đúng đích SPEC khai, và mống mắt tròn vẫn tròn theo định nghĩa.
    · `W_mi` = smoothstep((ρ_mi(θ) − ρ) / dải), bằng ĐÚNG 0 trên và ngoài vòng mi. Đây là thứ
      thay chỗ cho mặt nạ bảo vệ: bờ mi, lông mi, khoé mắt, da quanh mắt đứng yên theo DỰNG,
      không theo một mặt nạ nhân vào sau. Phần mống mắt khuất sau mi (đỉnh/đáy vòng —
      `anatomy.SPEC` đo 475 cao hơn bờ mi trên 5,84 px) không có gì để phóng nên không mất gì;
      phần sát bờ mi phóng dần về 0 trong dải — mi «nuốt» phần mống mắt lớn thêm.

    VÌ SAO ĐO DẢI MI DỌC TIA TỪ `c` chứ không theo khoảng cách Euclid tới bờ mi (bản nháp đầu):
    det J = (1 − kW)(1 − kW − k·ρ·∂W/∂ρ), k = s/(1+s) — CHỈ đạo hàm theo bán kính có mặt, đạo
    hàm theo góc chỉ sinh trượt, không sinh gấp. Dựng W đơn điệu không tăng dọc mọi tia thì:
      · Phóng (k > 0): det ≥ (1 − k)² ≈ 0,81 ở MỌI cấu hình, dải hẹp cỡ nào cũng vậy — nên dải
        mi được phép hẹp (`EYEBALL_LID_FEATHER_IPD`) và mống mắt nhìn thấy phóng gần đều.
      · Thu (k < 0): cần ρ·|∂W/∂ρ| < (1 + |k|W)/|k| — dải mi nở theo |k|·ρ_mi
        (`EYEBALL_LID_FOLD_FACTOR`), bảo đảm bằng dựng thay vì bằng may.
    Khoảng cách Euclid không có bảo đảm đó: khi tâm mống mắt sát một bờ mi, đi ra xa tâm là đi
    XA chính bờ mi ấy ⇒ ∂W/∂ρ > 0 ⇒ phóng cũng gấp được. Trên cùng 4 ảnh studio, bản nháp Euclid
    (dải cố định 0,035 IPD) đo det −100 ≥ 0,402; bản tia (dải nở theo |k|·ρ_mi) ≥ 0,541.

    ═══ COST ═══
    The window is the bounding box of the fade disc around the iris (≲ 0.33 IPD per side). The lid
    ray table depends only on the FACE, so it is computed once per face (`_EYEBALL_LID_MEMO`), not
    per drag frame. No solve, no grid, no full-frame `cv2.resize` — cheaper than the MLS branch it
    replaces.

    `xem-trước ↔ xuất`: mọi đại lượng là hàm LIÊN TỤC của toạ độ landmark (co theo khổ) và của
    toạ độ pixel, đơn vị IPD — không lượng tử theo lưới, nên hai khổ cho cùng một hình học.
    """
    windows = []
    note: dict = {}
    for key, gname in EYEBALL_KEYS.items():
        value = float(getattr(gp, key, 0.0) or 0.0)
        if value == 0.0:
            continue
        one = (_eyeball_one(shape, face, key, value) if rest is None
               else _eyeball_on_rest(shape, face, key, value, *rest))
        if one is None:
            continue
        win, dx, dy, info = one
        windows.append((win, dx, dy))
        note[f"{gname}_scale"] = info["scale"]
        note[f"{gname}_window_px"] = info["window_px"]
    if not windows:
        return None
    return {"windows": windows, "note": note}


#: Bán kính làm mượt trường của nhóm VIỀN, đơn vị IPD. 0 là tắt.
#:
#: VÌ SAO CẦN — 04/08/2026, Đại ca gửi ảnh Evoto cạnh ảnh app và nói «nhìn ko còn là người».
#: Soi ở mức phóng cao thấy một đường LƯỢN SÓNG nhạt chạy dọc ngoài viền mặt mới, đúng chỗ má
#: cũ — thứ Đại ca gọi là «có một lớp layer bên dưới giữ lại». Chu kỳ sóng đo được ~15 px trên
#: ảnh IPD 211, khớp ĐÚNG khoảng cách điểm điều khiển trên đường viền (48 knot × 2 điểm giữa
#: đoạn ≈ 96 mẫu quanh chu vi ~1500 px). Tức đó là dấu vân của chính tập điểm MLS in ra ảnh:
#: mỗi điểm kéo mạnh vùng quanh nó, giữa hai điểm trường võng xuống. Trên da thì không thấy vì
#: da trơn; ngay ngoài viền có mép mặt/nền tương phản cao nên mọi gợn đều lộ.
#:
#: HAI HƯỚNG ĐÃ THỬ VÀ LOẠI (đừng làm lại):
#:   · Nới hàng rào `warp_fade_out`: 0 tác dụng — trường đã tự chết trước hàng rào.
#:   · Bỏ mặt nạ bảo vệ cho nhóm viền: TỆ HƠN HẲN, gợn nặng thêm. Hoá ra mặt nạ đang vô tình
#:     làm dịu chứ không phải nó gây ra gợn.
#:
#: Cách chữa đúng là lọc thông thấp CHÍNH TRƯỜNG: biến dạng mình muốn biến thiên chậm (cả gò
#: má, hàng trăm px), còn gợn nằm ở tần số của khoảng cách điểm điều khiển. Một bộ lọc rộng
#: 0.10 IPD giết gợn mà gần như không đụng phần biến dạng thật.
#:
#: CÁI GIÁ, ĐO ĐƯỢC: mất một phần biên độ. Trên demo_train_40 kéo 8 thanh viền hết cỡ, bề ngang
#: mặt/IPD 2.3019 → 2.1073 (không lọc) → 2.1259 (lọc 0.10), tức giữ 89% mức thon. Đổi 11% biên
#: độ lấy một khuôn mặt không còn vệt sóng là món hời; muốn bù thì nâng `max_disp`, đừng hạ số này.
OUTLINE_SMOOTH_IPD = 0.10

#: Hàng rào hình học khi có slider TOÀN CỤC (`face_size`) đang bật — xem khối ghi chú ở
#: `_grouped_protected_displacement`. Đơn vị IPD, đo từ VIỀN MẶT ra ngoài.
#:
#: 2.20 chọn theo giải phẫu chứ không theo cảm giác: vành tai đo được nằm 0.6–0.9 IPD ngoài viền
#: mặt, tóc mai buông xuống tới 1.5–1.9 IPD. Hàng rào phải nằm NGOÀI cả hai thì chỗ tắt dần mới
#: không cắt ngang một sợi tóc nào — đó là toàn bộ mục đích. Rộng hơn nữa thì phần nền sát gáy
#: bắt đầu co theo và `bg_peak_ipd` (cổng 2.0) là thước bắt đúng chuyện đó.
#:
#: `IN` 1.20 giữ dải biên độ ĐẦY ĐỦ trùm hết đầu và tai, rồi mới tắt dần trên quãng 1.0 IPD —
#: quãng dài gấp 2.5 lần bản gốc (0.35→0.75), nên độ dốc trên mỗi pixel nhỏ hơn chừng ấy lần.
GLOBAL_FADE_IN_IPD = 1.20
GLOBAL_FADE_OUT_IPD = 2.20


def _smooth_outline_field(dx: np.ndarray, dy: np.ndarray, shape: tuple[int, int],
                          g: int, ipd: float) -> tuple[np.ndarray, np.ndarray]:
    """
    Lọc thông thấp trường của nhóm viền, ĐẲNG HƯỚNG TRONG KHÔNG GIAN ẢNH.

    Lưới MLS là g×g nhưng nó phủ một tấm ảnh w×h KHÔNG vuông, nên một ô lưới rộng `w/g` px và
    cao `h/g` px — hai số khác nhau. Làm mờ bằng một sigma duy nhất trên lưới là làm mờ nhiều
    hơn theo chiều ảnh dài hơn, tức bóp méo chính thứ mình đang định giữ. Quy đổi riêng từng
    chiều thì phép lọc mới tròn trên ảnh.

    Sigma theo IPD chứ không theo pixel — bất biến số 2: cùng preset, cùng kết quả ở mọi khổ.
    """
    h, w = shape
    r = OUTLINE_SMOOTH_IPD * max(ipd, 1e-6)
    sx = r / max(w / g, 1e-6)
    sy = r / max(h / g, 1e-6)
    if sx < 0.3 and sy < 0.3:
        return dx, dy                       # nhỏ hơn nửa ô lưới thì lọc không đổi được gì
    kx = max(3, (int(sx * 6) | 1))
    ky = max(3, (int(sy * 6) | 1))
    return (cv2.GaussianBlur(dx, (kx, ky), sx, sigmaY=sy),
            cv2.GaussianBlur(dy, (kx, ky), sx, sigmaY=sy))


#: ═══ BẢN 8 (26/09, Q1/E4): CỬA SỔ LƯỚI MỊN CHO HAI NHÓM KHE MI ═══════════════════════════════
#:
#: BỆNH ĐO ĐƯỢC: cổng dư lượng đối xứng đỏ ở `eye_height` (studio, trung vị 5,04 > 5,0) dù spec
#: YÊU CẦU hai bên đúng bằng nhau sau bù tư thế (lệch 0,00 trên cả 11 ảnh). Chỗ lệch nằm ở phần
#: GIAO: lưới MLS 192² neo KHUNG, ảnh bán thân IPD ~175 px @1024 ⇒ một ô 5,3 px ≈ 0,03 IPD, trong
#: khi bờ mi dời ±0,018 IPD cách vòng mống mắt đứng yên chừng 0,1 IPD — lưới thô + bicubic giao
#: 83–99 % biên độ, mỗi bên một khác. Đổi CẢ lưới 192 → 384: trung vị 5,04 → 2,39 (jaw đứng yên
#: 3,82 → 3,85 — viền không thiếu độ phân giải) nhưng MLS nhóm mắt 25 → 102 ms, không trả nổi.
#:
#: CÁCH CHỮA: lưới thô vẫn giải như cũ; phóng nó lên lưới `EYE_FINE_FACTOR × g` (CÙNG neo khung
#: — bicubic g → 2g lấy mẫu đúng các nút tâm-ô của lưới mịn), rồi giải MLS CHÍNH XÁC tại các nút
#: mịn trong cửa sổ = hộp điểm điều khiển ĐANG DỊCH + `EYE_FINE_MARGIN_IPD`, pha về lưới phóng
#: trên `EYE_FINE_FEATHER` nút mép. Ở mép cửa sổ trường đã trơn nên hai bản gần như trùng — không
#: có đường nối. Chỉ vài nghìn nút ⇒ vài ms. Hộp tính theo TỈ LỆ KHUNG nên xem trước và xuất
#: chọn cùng một cửa sổ.
EYE_FINE_GROUPS = frozenset({"eyes_l", "eyes_r"})
EYE_FINE_FACTOR = 2
EYE_FINE_MARGIN_IPD = 0.15
EYE_FINE_FEATHER = 4


def _eye_fine_field(dx: np.ndarray, dy: np.ndarray, shape: tuple[int, int], face: Face,
                    src: np.ndarray, dst: np.ndarray, mass: np.ndarray | None,
                    alpha: float, gpu: bool) -> tuple[np.ndarray, np.ndarray]:
    """Lưới thô `g×g` → lưới `EYE_FINE_FACTOR·g` với cửa sổ khe mi giải MLS chính xác."""
    h, w = shape
    g = dx.shape[0]
    G = g * EYE_FINE_FACTOR
    fx = cv2.resize(dx, (G, G), interpolation=cv2.INTER_CUBIC)
    fy = cv2.resize(dy, (G, G), interpolation=cv2.INTER_CUBIC)
    moving = np.linalg.norm(dst - src, axis=1) > 1e-6
    if moving.any():
        pad = EYE_FINE_MARGIN_IPD * float(face.ipd)
        pts = np.vstack([src[moving], dst[moving]])
        lo, hi = pts.min(0) - pad, pts.max(0) + pad
        i0, i1 = max(int(np.floor(lo[0] / w * G)), 0), min(int(np.ceil(hi[0] / w * G)) + 1, G)
        j0, j1 = max(int(np.floor(lo[1] / h * G)), 0), min(int(np.ceil(hi[1] / h * G)) + 1, G)
        if i1 - i0 > 2 * EYE_FINE_FEATHER and j1 - j0 > 2 * EYE_FINE_FEATHER:
            gx = (np.arange(i0, i1, dtype=np.float32) + 0.5) * w / G - 0.5
            gy = (np.arange(j0, j1, dtype=np.float32) + 0.5) * h / G - 0.5
            xx, yy = np.meshgrid(gx, gy)
            win = np.stack([xx.ravel(), yy.ravel()], axis=1)
            warped = mls_rigid(dst, src, win, alpha=alpha, mass=mass, gpu=gpu)
            ex = (warped[:, 0] - win[:, 0]).reshape(len(gy), len(gx))
            ey = (warped[:, 1] - win[:, 1]).reshape(len(gy), len(gx))

            def _ramp(n: int) -> np.ndarray:
                k = np.arange(n, dtype=np.float32)
                u = np.clip(np.minimum(k, n - 1 - k) / EYE_FINE_FEATHER, 0.0, 1.0)
                return u * u * (3 - 2 * u)

            beta = _ramp(len(gy))[:, None] * _ramp(len(gx))[None, :]
            fx[j0:j1, i0:i1] += (ex - fx[j0:j1, i0:i1]) * beta
            fy[j0:j1, i0:i1] += (ey - fy[j0:j1, i0:i1]) * beta
    return fx.astype(np.float32), fy.astype(np.float32)


def _group_grid_fields(shape: tuple[int, int], face: Face, p: ReshapeParams,
                       t: EngineTuning, outline_curve: np.ndarray | None = None,
                       boundary_xy: np.ndarray | None = None, *, gpu: bool = False,
                       eye_exact: bool = False
                       ) -> list[tuple[str, ReshapeParams, np.ndarray, np.ndarray, int]]:
    """
    Giải từng nhóm ở lưới MLS và cache chính các lưới nhỏ đó.

    `eye_exact` (công thức bản 8): hai nhóm khe mi giao ĐÚNG biên độ spec khai — `anatomy.field
    (rim_plateau=True)` + cửa sổ lưới mịn `_eye_fine_field`. Hàng của hai nhóm ấy khi đó mang lưới
    `EYE_FINE_FACTOR × g` thay vì `g`; mọi người đọc phóng lưới bằng `cv2.resize` về khổ ảnh nên
    không ai phụ thuộc cỡ lưới.

    `gpu` đi vào CẢ HAI khoá ô nhớ dưới đây, không chỉ vào lời gọi `mls_rigid`. Xem
    `gpu_dang_dung()`: hai ô nhớ này khoá theo KHỔ ẢNH, và ảnh nguồn nhỏ hơn khổ xem trước thì
    khổ xem trước BẰNG khổ xuất — lúc đó thiếu nhãn này là lượt xuất nhặt lại nguyên trường
    tính trên GPU của lượt xem trước, tức ảnh xuất lặng lẽ rời khỏi CPU. Đây là cái bẫy nguy
    hiểm nhất của cả bản vá, vì nó chỉ nổ trên ẢNH NHỎ và không nổ trên bộ ảnh demo.
    """
    gpu_on = gpu_dang_dung(gpu)
    outline_sig = (
        None if outline_curve is None else
        hashlib.blake2b(
            np.ascontiguousarray(outline_curve, np.float32).tobytes(),
            digest_size=16,
        ).digest()
    )
    # Boundary tham gia khoá memo cùng lý do với outline_curve: hai contour khác nhau cho hai
    # tập neo khác nhau, memo trộn chúng là giao trường của ảnh trước cho ảnh sau.
    boundary_sig = (
        None if boundary_xy is None else
        hashlib.blake2b(
            np.ascontiguousarray(boundary_xy, np.float32).tobytes(),
            digest_size=16,
        ).digest()
    )
    key = (_disp_key(shape, face, p, t), outline_sig, boundary_sig, gpu_on, bool(eye_exact))
    hit = _GROUP_GRID_MEMO.get(key)
    if hit is not None:
        return hit

    h, w = shape
    g = int(np.clip(t.mls_grid, 64, 512))
    gy, gx = np.mgrid[0:g, 0:g].astype(np.float32)
    gx = (gx + 0.5) * w / g - 0.5
    gy = (gy + 0.5) * h / g - 0.5
    grid = np.stack([gx.ravel(), gy.ravel()], axis=1)

    # Chữ ký dùng chung cho ô nhớ TỪNG NHÓM. Không gộp `p` vào đây — cả điểm của ô này là để
    # tham số của nhóm KHÁC đổi mà nhóm này vẫn trúng.
    one_base = (shape, _face_sig(face), dataclasses.astuple(t), g, gpu_on, bool(eye_exact))
    one_slots = GROUP_ONE_SLOTS if _memo_slots(shape) > 1 else 0

    fields = []
    for name, gp, outline in _group_params(p):
        # `outline_sig`/`boundary_sig` chỉ vào khoá của nhóm THẬT SỰ đọc chúng: đường viền chỉ
        # đi vào nhóm `outline`/`face_scale` (xem lời gọi `_line_handle_samples` ngay dưới), còn
        # `boundary_xy` chỉ đi vào nhánh `anatomy.build`. Nhét cả hai vào mọi nhóm là bắt nhóm
        # mắt trượt ô nhớ mỗi khi contour đổi — đúng thứ ô nhớ này sinh ra để tránh.
        one_key = (name, dataclasses.astuple(gp), one_base,
                   outline_sig if name in ("outline", "face_scale") else None,
                   boundary_sig if (name not in _CURVE_GROUPS and name != "headpose"
                                    and name not in EYEBALL_GROUPS) else None)
        if one_slots:
            hit1 = _GROUP_ONE_MEMO.get(one_key)
            if hit1 is not None:
                fields.append(hit1)
                continue
        if name in EYEBALL_GROUPS:
            # ── EYEBALL SIZE: CÙNG CỜ HIỆU `None` VỚI ĐƯỜNG B CỦA TƯ THẾ ĐẦU ─────────────────
            # Nhóm này không có lưới thô: `_grouped_protected_displacement` thấy `None` thì gọi
            # `_eyeball_field` và dựng trường ở khổ đầy đủ, CHỈ trong cửa sổ khe mi. Lý do và số
            # đo ở khối chú thích của `_eyeball_field`. Hàng không mang mảng, cùng lẽ với nhánh
            # Tư thế đầu ngay dưới (ô nhớ này trần 3 ô ở mọi khổ).
            row = (name, gp, None, None, 0)
            if one_slots:
                _GROUP_ONE_MEMO.put(one_key, row, shape, slots=one_slots)
            fields.append(row)
            continue
        if name == "headpose" and HEADPOSE_TAM_GIAC:
            # ── ĐƯỜNG B: NHÓM NÀY TÍNH THẲNG Ở KHỔ ĐẦY ĐỦ, HÀNG CHỈ MANG CỜ HIỆU ────────────
            # `dx = dy = None` là cờ, không phải "chưa tính". `_grouped_protected_displacement`
            # thấy `None` thì gọi `_headpose_raster_field` — xem khối chú thích ở đó vì sao lưới
            # 192² bán lại đúng thứ vừa mua (p95 1,29 px so với 0,12 px).
            #
            # Hàng KHÔNG mang mảng, và đó là điều BẮT BUỘC chứ không phải cho gọn: ô nhớ
            # `_GROUP_GRID_MEMO` ngay cuối hàm này gọi `put(..., (1, 1))`, tức 3 ô ở MỌI khổ ảnh.
            # Nhét vào đó hai mảng cỡ hộp ở 45 MP (98 MB một mục) là ~294 MB im lặng. Mảng thật
            # do `_HEAD_RASTER_MEMO` giữ, trần theo KHỔ THẬT.
            #
            # BÁO TRƯỚC MỘT CHỖ SẼ NỔ KHI BẬT CỜ, ở file KHÁC nên không sửa ở đây:
            # `engine/bench/corpus/metrics.py` (`raw_peak_of`) duyệt hàng của hàm này rồi gọi thẳng
            # `cv2.resize(low_x, …)` không hỏi `None`. Nó sẽ `TypeError` nếu chạy đo corpus với
            # `HEADPOSE_TAM_GIAC=1` VÀ ba thanh khác 0 — hai test còn lại (`test_reshape_all`,
            # `test_reshape_fold`) chỉ đọc `item[4]` nên không sao. Ai bật cờ cho đường đo corpus
            # thì thêm đúng một nhánh `if low_x is None: continue` bên đó.
            row = (name, gp, None, None, 0)
            if one_slots:
                _GROUP_ONE_MEMO.put(one_key, row, shape, slots=one_slots)
            fields.append(row)
            continue
        if name == "headpose":
            # ── NHÓM DUY NHẤT KHÔNG ĐI QUA MLS, VÀ ĐÂY LÀ LÝ DO ─────────────────────────────
            # Tư thế đầu là phép xoay CẢ KHỐI gương mặt rồi chiếu (`headpose.displace`; đường tam
            # giác: `headpose.render_inverse`) — một trường dời TOÀN CỤC, trơn, có sẵn giá trị ở
            # mọi điểm, nên chi tiết bên trong khuôn mặt không bị vá mỗi vùng một kiểu. Đó là thứ
            # Evoto làm: GIỮ TOÀN BỘ PHẦN BÊN TRONG khuôn mặt, chỉ warp cả khối.
            #
            # Đưa nó qua `mls_rigid` là PHÁ chính bảo đảm đó. MLS-rigid tái tạo chính xác phép
            # dời cứng (xoay + tịnh tiến) nhưng KHÔNG tái tạo được phép co một chiều: nó khớp
            # bình phương tối thiểu bằng những phép dời cứng CỤC BỘ, mỗi vùng một kiểu, và phần
            # chênh giữa các vùng hiện ra đúng dưới dạng biến dạng cục bộ. Áp thẳng thì sai số
            # bằng 0 theo dựng, và rẻ hơn hẳn — không giải hệ nào cả.
            #
            # Trường ra vẫn CỘNG vào cùng một tổng với các nhóm bóp mặt, nên ảnh vẫn chỉ bị lấy
            # mẫu ĐÚNG MỘT LẦN như mọi nhóm khác.
            from . import headpose
            # `nghich=True` — BẮT BUỘC. Lưới ở đây là lưới ĐÍCH và `cv2.remap` hỏi "pixel đích
            # này lấy màu từ đâu", nên trường phải là ánh xạ ngược. Các nhóm khác đạt điều đó
            # bằng cách gọi `mls_rigid(dst, src, grid)` — tráo thứ tự tham số; nhóm này không đi
            # qua MLS nên không ai tráo hộ, và nó đã chạy NGƯỢC suốt buổi sáng 04/08 (đo được:
            # ngẩng +100 làm chóp mũi đi XUỐNG 14,6 px thay vì lên 13,2 px).
            d = headpose.displace(face, gp.head_pitch, gp.head_yaw, gp.head_roll,
                                  grid, nghich=True)
            warped = grid if d is None else grid + d
        elif name == "face_scale":
            warped = _face_scale_grid(face, gp, grid)
        elif name in _CURVE_GROUPS:
            src, dst, mass = _line_handle_samples(
                face, gp, name,
                outline_curve if name in ("outline", "face_scale") else None,
                rim=eye_exact,
            )
            warped = mls_rigid(dst, src, grid, alpha=float(t.mls_alpha), mass=mass, gpu=gpu_on)
        else:
            src, dst = anatomy.build(face, gp, budget=_ANATOMY_BUDGET,
                                     boundary_xy=boundary_xy, rim_plateau=eye_exact)
            if outline:
                src, dst = _smooth_outline_controls(face, gp, src, dst)
            warped = mls_rigid(dst, src, grid, alpha=float(t.mls_alpha), gpu=gpu_on)
        dx = (warped[:, 0] - grid[:, 0]).reshape(g, g).astype(np.float32)
        dy = (warped[:, 1] - grid[:, 1]).reshape(g, g).astype(np.float32)
        if name == "outline" and OUTLINE_SMOOTH_IPD > 0.0:
            dx, dy = _smooth_outline_field(dx, dy, (h, w), g, float(face.ipd))
        if eye_exact and name in EYE_FINE_GROUPS:
            dx, dy = _eye_fine_field(dx, dy, (h, w), face, src, dst, mass,
                                     float(t.mls_alpha), gpu_on)
        dx.flags.writeable = False
        dy.flags.writeable = False
        # Số điểm điều khiển, để `reshape_groups` trong LAST_GUARD nói được nhóm nào giải bằng
        # bao nhiêu điểm. `face_scale` và `headpose` tính bằng CÔNG THỨC chứ không giải hệ nào,
        # nên chúng khai 0 — và 0 ở đây là thông tin thật, không phải chỗ trống.
        row = (name, gp, dx, dy, 0 if name in ("face_scale", "headpose") else len(src))
        if one_slots:
            # Mảng đã khoá chỉ-đọc ở hai dòng trên nên chia sẻ giữa các khung là an toàn —
            # cùng hợp đồng chỉ-đọc mà `_GROUP_GRID_MEMO` vẫn dựa vào.
            _GROUP_ONE_MEMO.put(one_key, row, shape, slots=one_slots)
        fields.append(row)

    # Trần ô theo LƯỚI MLS, không theo khổ ảnh: mỗi mục ở đây chỉ là 6 nhóm × 2 mảng 192² =
    # 1,7 MB dù ảnh 45 MP. Cho phép 3 ô ở mọi khổ — đây chính là ô nhớ mà ảnh hai người đang
    # đá qua đá lại, và giữ nó rộng là món rẻ nhất trong cả đợt.
    _GROUP_GRID_MEMO.put(key, fields, (1, 1))
    return fields


def _protect_weights(shape: tuple[int, int], face: Face, p: ReshapeParams,
                     t: EngineTuning, mc: MaskCache,
                     disp_ipd: float | None = None,
                     box: tuple[int, int, int, int] | None = None) -> np.ndarray:
    """
    Cực đại theo pixel của trường ảnh hưởng các slider ĐANG BẬT. Xem ghi chú trong `warp`.

    `disp_ipd` BẮT BUỘC truyền khi có: bề rộng dải chuyển tiếp của mặt nạ phải lớn hơn 1.5 lần
    biên độ dịch chuyển, nếu không CHÍNH MẶT NẠ sinh ra nếp gấp. Đo được khi quên truyền: kéo
    hết cỡ `face_width_l` cho 676 pixel Jacobian âm, trong khi trường dịch chuyển TRƯỚC khi nhân
    mặt nạ có 0. Nghĩa là nếp gấp hoàn toàn do mép mặt nạ quá dốc, không phải do phép warp.

    `box` cắt kết quả về hộp hàng rào TRƯỚC khi lấy cực đại giữa các slider — ngoài hộp thì
    trọng số này sẽ được nhân với một trường bằng đúng 0.0, nên phép `maximum` ở đó là công
    không ai đọc. Cực đại là phép TỪNG PIXEL nên cắt trước hay cắt sau ra cùng một mảng, từng
    bit. (Bản thân `protect.weights` vẫn dựng cả khung — phần phóng lưới 512 → khổ ảnh của nó
    không cắt được mà vẫn trùng bit, xem báo cáo.)
    """
    def _cut(a: np.ndarray) -> np.ndarray:
        if box is None:
            return a
        y0, y1, x0, x1 = box
        return a[y0:y1, x0:x1]

    active = [k for k in anatomy.SPEC if float(getattr(p, k, 0.0)) != 0.0]
    if not active:
        return _cut(mc.protect)
    out = None
    for k in active:
        try:
            w = _cut(protect.weights(shape, face, mc, k, t, disp_ipd=disp_ipd))
        except Exception:
            # Module bảo vệ hỏng KHÔNG được làm hỏng việc bóp mặt. Lùi về mặt nạ cũ, vốn vẫn
            # chặn được mống mắt — thà bảo vệ ít hơn còn hơn không warp được gì.
            return _cut(mc.protect)
        out = w if out is None else np.maximum(out, w)
    return out if out is not None else _cut(mc.protect)


#: Bề rộng lọc thông thấp cho mặt nạ bảo vệ của Face Size, đơn vị IPD. Xem `_lowpass_keep`.
#:
#: QUÉT ĐO ĐƯỢC trên 5 ảnh demo, `face_size = 30` (gợn = lệch chuẩn thành phần xuyên tâm sau khi
#: bỏ 8 hài đầu, trên vòng bám viền mặt; rò nền = dịch chuyển lớn nhất ở vùng cách viền > 0.6 IPD):
#:
#:      σ (IPD)   gợn p50    gợn max   biên độ p50   rò nền max
#:      0.00      0.00230    0.00389     0.0308       0.00177     ← bản cũ
#:      0.04      0.00204    0.00361     0.0308       0.00184
#:      0.07      0.00168    0.00329     0.0308       0.00204
#:      0.10      0.00127    0.00302     0.0307       0.00225
#:      0.14      0.00095    0.00269     0.0297       0.00244     ← chọn
#:      0.20      0.00059    0.00212     0.0281       0.00271
#:
#: Chọn 0.14: gợn p50 giảm 59% mà biên độ chỉ mất 3.6% và rò nền lên 0.00244 IPD — 0.71 px ở IPD
#: 290, tức dưới một pixel, ở vùng nền cách viền mặt hơn nửa IPD. 0.20 rẻ hơn về gợn nhưng ăn
#: 8.8% biên độ, và biên độ là thứ người dùng cảm được ngay còn 0.0006 IPD gợn thì không.
FACE_SCALE_KEEP_BLUR = 0.14


def _lowpass_keep(keep: np.ndarray, face: Face, t: EngineTuning,
                  mc: MaskCache, amp: float) -> np.ndarray:
    """
    Lọc thông thấp mặt nạ bảo vệ TRƯỚC KHI nhân, CHỈ cho nhóm `face_scale`.

    =============================================================================================
    ĐÂY MỚI LÀ NGUỒN THẬT CỦA ZIGZAG FACE SIZE — không phải MLS, không phải lưới thưa
    =============================================================================================
    Đo tách từng giai đoạn của đường production ở `face_size = 30` (độ gợn của thành phần xuyên
    tâm trên vòng bám viền mặt, đơn vị IPD):

        giai đoạn                        03062026    demo_16    demo_25
        1. trường thô (giải tích)         0.00009    0.00007    0.00062
        2. × hàng rào nền (`fade`)        0.00009    0.00007    0.00062
        3. × MẶT NẠ BẢO VỆ                0.00323    0.00208    0.00397     ← nhân 23–36 lần
        4. × hàng rào tô-pô               0.00323    0.00208    0.00390

    Bước 3 là chỗ duy nhất độ gợn xuất hiện, và nó tăng 23–36 lần chỉ trong một phép nhân.

    CƠ CHẾ: `protect.keep_for` là tích của các lớp ngữ nghĩa — tóc, nền, cổ, tai, confidence của
    bộ phân vùng. Chúng bám theo TỪNG SỢI TÓC và từng mép phân vùng, nên dọc viền mặt mặt nạ này
    dao động dữ dội: đo được trên chính vòng thăm dò, giá trị chạy từ 0.023 tới 1.0 với độ gợn
    0.075–0.128 (thang 0..1).

    Với slider viền mặt thì không sao: `envelope` của chúng chỉ mở ở một cung ngắn, nên phần mặt
    nạ gồ ghề nằm ngoài vùng có dịch chuyển. `face_size` là slider DUY NHẤT có envelope = 1.0
    trên TOÀN BỘ khuôn mặt (nó thuộc `protect.GLOBAL_KEYS`), nên nó nhân trọng số gồ ghề ấy vào
    một phép giãn đều ở mọi điểm — và một phép đồng dạng nhân với hàm dao động thì không còn là
    đồng dạng nữa. Viền mặt lượn sóng. Đó chính là "ở 30 vẫn đang bị zigzag hơi nhẹ".

    CÁCH SỬA: hạ tần số của MẶT NẠ, không hạ biên độ của slider. σ = 0.10 IPD (≈ 29 px ở IPD 290)
    là ngắn hơn mọi cấu trúc giải phẫu mà mặt nạ cần phân biệt (bề ngang cánh mũi 0.35 IPD, bề
    dày vành tai 0.30 IPD) nhưng dài hơn hẳn bước dao động của mép phân vùng và sợi tóc.

    VÌ SAO CHỈ `face_scale`: mọi nhóm khác dựa vào mép sắc của mặt nạ để KHÔNG kéo tóc/nền, và ở
    đó mép sắc nằm ngoài vùng ảnh hưởng nên không sinh gợn. Làm mượt mặt nạ cho chúng chỉ mở
    thêm đường rò mà không sửa được gì. Face Size thì ngược lại: nó vốn phải phóng cả cái đầu,
    tóc đi theo mặt là ĐÚNG chứ không phải rò.

    LỚP HARD KHÔNG ĐƯỢC LÀM MƯỢT. Lỗ bảo vệ mống mắt có bán kính cỡ 0.10 IPD; blur σ = 0.14 IPD
    xoá gần hết nó, và mất lỗ đó là mất bất biến "mống mắt giữ hình" của cả repo. Nên kết quả
    được lấy `min` với lớp HARD nguyên vẹn: mọi chỗ mặt nạ cứng đang ghim thì vẫn ghim y như cũ,
    chỉ các lớp SOFT (tóc/nền/cổ/tai/confidence) được hạ tần số.
    """
    sigma = max(FACE_SCALE_KEEP_BLUR * float(face.ipd), 0.8)
    k = int(round(sigma * 3.0)) | 1
    out = cv2.GaussianBlur(np.ascontiguousarray(keep, np.float32), (k, k), sigma,
                           borderType=cv2.BORDER_REPLICATE)
    try:
        pf = protect.field(mc.bgr, face, t)
        hard = pf.hard("face_size", float(amp))
        if hard.shape[:2] != out.shape[:2]:
            hard = cv2.resize(hard, (out.shape[1], out.shape[0]),
                              interpolation=cv2.INTER_LINEAR)
        out = np.minimum(out, hard)
    except Exception:
        # Không dựng được trường bảo vệ thì thà giữ mặt nạ GỐC (sắc, có lỗ mống mắt) còn hơn
        # giao một bản đã làm mượt mà mất lớp hard. Chữa zigzag không được phép mở mắt búp bê.
        return np.clip(np.asarray(keep, np.float32), 0.0, 1.0)
    return np.clip(out, 0.0, 1.0)


#: Cờ A/B của phép KÉO MẶT NẠ VỀ HÌNH HỌC ĐÍCH (RS-01a, 18/09/2026). `False` = trùng bit đường
#: trước 18/09. Để lại cờ vì đây là thay đổi PIXEL của một thanh đã nghiệm thu, và người đi sau
#: phải bật/tắt được mà không phải dựng lại hai cây.
FACE_SCALE_KEEP_PULLBACK = True


def _pullback_keep(keep: np.ndarray, face: Face, p: ReshapeParams) -> np.ndarray:
    """
    Lấy mặt nạ bảo vệ của `face_scale` TẠI NGUỒN mà pixel đích này lấy màu về, chứ không tại
    chính toạ độ đích.

    =============================================================================================
    VÌ SAO — MỘT MẶT NẠ DỰNG TRÊN HÌNH HỌC NGUỒN ĐANG BỊ NHÂN VÀO ÁNH XẠ NGHỊCH ĐÁNH CHỈ SỐ
    THEO PIXEL ĐÍCH
    =============================================================================================
    `_face_scale_grid` trả ánh xạ NGHỊCH: ô nhớ ở pixel ĐÍCH `y` nói "lấy màu ở `x = c + (y−c)/
    (1+a)`". Còn `protect.keep_for` dựng mọi lớp của nó trên ẢNH NGUỒN — `d_out` đo từ oval
    NGUỒN, `seg_bg` là hậu nghiệm của bộ phân vùng trên ẢNH NGUỒN. Dòng `dx * keep` ghép hai thứ
    ấy lại bằng cách đọc `keep` ở chỉ số `y`, tức HỎI MỘT CÂU VỀ NGUỒN Ở TOẠ ĐỘ ĐÍCH.

    Hai dấu KHÔNG đối xứng, và đó chính là chữ ký của lỗi này:
      · PHÓNG (a > 0): viền mới nằm ~a·R ≈ 0,09 IPD NGOÀI oval nguồn — đúng dải `seg_bg` bắt đầu
        dựng lên — nên `keep` ở đó đã tụt dưới 1 và phép phóng bị xén.
      · THU  (a < 0): viền mới nằm TRONG oval nguồn, nơi `keep` bằng 1 — không xén gì.

    ĐO TRƯỚC KHI SỬA (cây gốc /tmp/sky-lan-goc, 5 ảnh, khổ 1600, lấy ở 36 điểm oval, tỉ số
    |u|/|u_lý_tưởng| tại vị trí ĐÍCH lý tưởng `y = c + (1+a)(S−c)`):

        ảnh                   +100 |u|/|u_ý| med   keep@NGUỒN   keep@ĐÍCH   r(tỉ_số, keep@đích)
        BCPP_03062026_L3_8          0,917             0,993       0,956          +0,363
        BCPP_09072026_L1_12         0,927             0,997       0,971          +0,947
        BCPP_16062026_L1_11         0,963             0,998       0,978          +0,980
        BCPP_24062026_L1 - 22       0,954             0,997       0,975          +0,978
        demo_train_36               0,947             0,997       0,974          +0,986
        cùng năm ảnh ở −100:        0,994…0,999       0,993…0,998 1,000          (không thiếu)

    `keep@NGUỒN` gần như BẰNG NHAU ở cả hai dấu (0,993–0,998) trong khi `keep@ĐÍCH` chỉ tụt ở
    dấu DƯƠNG — tức thiếu hụt không đến từ mặt nạ "chặt quá", nó đến từ CHỖ ĐẶT THƯỚC. Tương
    quan +0,95…+0,99 trên bốn trên năm ảnh là bằng chứng trực tiếp: phần trăm biên độ bị mất đi
    theo đúng giá trị mặt nạ tại điểm đích.

    CÁCH SỬA, VÀ VÌ SAO NÓ KHÔNG PHẢI LÀ "NỚI HÀNG RÀO". Hàng rào nền (`fade`, 1,20→2,20 IPD khi
    `face_size` bật) được nhân vào trường Ở CHỖ KHÁC, TRƯỚC hàm này, và KHÔNG bị đụng tới: cái
    chặn nền đứng nguyên chỗ cũ. Ở đây chỉ đổi HỆ QUY CHIẾU của mặt nạ ngữ nghĩa: kéo nó qua
    đúng phép đồng dạng thuận, nên nó đo khoảng cách tới CHỖ KHUÔN MẶT BÂY GIỜ ĐANG NẰM thay vì
    chỗ nó vừa rời đi. Quãng nới tuyệt đối đúng bằng a·(bán kính oval) ≈ 0,09 IPD ở ±100 và bằng
    0 ở giá trị 0 — nên cả hai đầu dải đều liên tục, không có bậc ở a = 0.

    `cv2.warpAffine(keep, M)` tính `ra(y) = keep(M⁻¹y)`; muốn `ra(y) = keep(c + (y−c)/(1+a))`
    thì `M` phải là phép đồng dạng THUẬN `x ↦ c + (1+a)(x−c)`. `BORDER_REPLICATE` an toàn ở cả
    hai dấu: xa viền `keep` đã bằng 0 (`geo` tắt hẳn ở `BG_FADE_OUT`), nên mép ảnh chỉ nhân bản
    số 0.

    =============================================================================================
    CHỈ CHẠY Ở DẤU PHÓNG (a > 0) — VÀ ĐÂY LÀ SỐ ĐO BẮT PHẢI LÀM VẬY
    =============================================================================================
    Bất đối xứng trong MÃ ở đây phản chiếu đúng một bất đối xứng CÓ THẬT: chỉ khi phóng thì vị
    trí đích mới rời khỏi vùng mà mặt nạ nguồn còn bằng 1.

    Đo 18/09: vá `_pullback_keep` thành bản KHÔNG chốt dấu rồi đo cả hai dấu bằng `_ti_so_vien`
    (khổ 1600) và `metrics.measure_slider` (khổ 1024), 3 khuôn mặt (BCPP_03062026_L3_8 ·
    BCPP_09072026_L1_12 · demo_train_36); mỗi ô là tắt → bật:

        dấu   viền |u|/|u_ý| med         biên độ (%IPD)               bg_peak_ipd
        +100  0,917…0,947 → 0,956…0,973   10,68…11,77 → 11,02…12,20   7,10…7,72 → 7,86…8,70
        −100  0,994…0,999 → 0,963…0,995   12,50…13,82 → 11,72…12,81   8,29…9,06 → 6,35…7,18
        (hair_peak_ipd cùng chiều: +100  6,75…8,75 → 7,76…9,61 · −100  7,93…10,27 → 5,77…8,30)

    Ở dấu THU không có gì để chữa — 0,994–0,999 đã
    là giao đủ, và bật vào còn kéo trung vị XUỐNG — mà cái giá là 6,1–7,3 % BIÊN ĐỘ thật của một
    thanh Boss đã nghiệm thu. Đó đúng là món đổi mà kho này đã từ chối một lần rồi, ghi ở
    `FACE_SCALE_KEEP_BLUR`: *«biên độ là thứ người dùng cảm được ngay»*. `bg_peak_ipd` ở dấu thu
    có đẹp lên (−21…−26 %) nhưng nó KHÔNG mua bằng chất lượng, nó mua bằng việc thanh trượt làm
    ít việc đi — đúng cùng một tỉ lệ với phần biên độ mất đi. `fold_pixels` = 0 ở cả 12 ca.

    CÁI GIÁ CÒN LẠI, NÓI THẲNG. Ở dấu PHÓNG, đo bằng ĐÚNG thước corpus
    (`bench/corpus/metrics.measure_slider`, khổ 1024), 8 khuôn mặt, đo 18/09 (script `rs01a_bg_hair_peak`
    là bàn đo nháp không còn trong kho; bảng chép nguyên dưới đây):

        chỉ số           TẮT             BẬT             đổi
        bg_peak_ipd      6,793…8,177  →  7,637…8,945     +9,4…+13,2 %
        hair_peak_ipd    5,992…8,749  →  6,681…9,611     +9,9…+16,4 %
        amp_ipd_pct      9,671…12,598 → 10,052…12,993    +1,4…+5,6 %   ← thứ mua được
        fold_pixels      0            →  0               (16/16 ca)
    Ở dấu THU cả ba cột đổi ĐÚNG 0,000 % trên cả 8 mặt — phép sửa chỉ chạy ở một dấu.

    CỘT THỨ TƯ, THÊM SAU LƯỢT RÀ SOÁT ĐỐI KHÁNG 18/09 — và nó phải nằm đây chứ không ở đâu khác,
    vì nó là đại lượng mà §1.9 của `tests/test_reshape_regression.py` ĐÃ đo cho tới chính hôm
    nay, và hàng đo nó bị thay trong CÙNG lượt sửa này. Tệ nhất |u| trên mọi pixel cách viền oval
    hơn 1,0 IPD (Euclid chính xác), preset `p` của §1.9, khổ 1024, cây gốc → cây này:

        BCPP_03062026_L3_8   8,153 → 9,731 px  (+19,4 %)   BCPP_16062026_L1_11  3,651 → 4,253
        BCPP_09072026_L1_12  3,279 → 3,658     (+11,6 %)   BCPP_24062026_L1-22  5,826 → 6,336

    Hai việc trong một lượt — thay cái thước, và làm đại lượng nó đo xấu đi — đọc riêng thì mỗi
    việc có lý, đọc chung thì giống hệt một khoản nợ bị xoá khỏi sổ. Nên nó KHÔNG bị xoá:
    `tests/test_face_size_keep_pullback.py` ghim đúng đại lượng ấy ở CẢ HAI dấu (`CONG_NGOAI_1IPD`),
    kèm đối chứng dương tắt/bật cờ. Và nói cho rõ nó KHÔNG phải trường rò qua hàng rào: trị số
    tuyệt đối vẫn bằng ĐÚNG 0 ngoài `GLOBAL_FADE_OUT_IPD` 2,20 ở cả hai cây — §1.9 chấm điều đó.

    Đó là hệ quả trực tiếp và KHÔNG tránh được của chính phép sửa: mặt nạ giờ đo khoảng cách tới
    viền MỚI, mà viền mới nằm ngoài viền cũ ~0,09 IPD, nên dải bảo vệ dịch ra đúng chừng ấy.
    Không có cách nào vừa giao đủ biên độ ở viền mới vừa giữ mặt nạ đứng ở viền cũ — hai đòi hỏi
    đó mâu thuẫn nhau. Trị số tuyệt đối vẫn nằm trong hàng rào `GLOBAL_FADE_OUT_IPD` 2,20 (trường
    bằng 0 tuyệt đối từ đó trở ra, §1.9 của bộ kiểm chấm điều này).

    PHẢI ĐỌC KÈM, nếu không thì bảng trên nghe như một cái giá nhỏ: mục tiêu thiết kế của kho là
    `metrics.GATES["bg_peak_ipd"] = 2,0` và engine TRƯỢT nó ở CẢ HAI đường — 6,8…8,2 TRƯỚC phép
    sửa. Tức nợ nền của `face_size` lớn gấp hơn ba lần mục tiêu, và phép sửa này làm nó nhích
    thêm một chút chứ không tạo ra nó. Đừng đọc «+13 %» thành «gần đạt»; và đừng lấy bảng này
    làm cớ để nới 2,0.

    ĐỪNG DẪN BA PHÉP THỬ BÓNG MA/HÀNG RÀO LÀM CHỨNG CHO KHỐI NÀY. `test_vien_lop6_bong_ma`
    (face_size = −100), `test_vien_lop6_nguong` (`preset_for` không có face_size) và
    `test_reshape_lambda_bat_bien_kho` (chỉ head_pitch) đều rơi vào nhánh `a <= 1e-9` ngay dòng
    đầu hàm này ⇒ TRÙNG BIT với cây gốc theo CẤU TRÚC, dù phép sửa đúng hay sai. Chỗ DUY NHẤT
    trong kho thật sự chấm cái giá ở dấu phóng là `tests/test_face_size_keep_pullback.py`.
    """
    spec = anatomy.SPEC["face_size"]
    value = safe_value("face_size", float(getattr(p, "face_size", 0.0) or 0.0))
    a = float(np.clip(value, -100.0, 100.0)) / 100.0 * spec.max_disp
    if not FACE_SCALE_KEEP_PULLBACK or a <= 1e-9:
        return keep
    s = 1.0 + a
    c = face.pts[FACE_SCALE_PIVOT].astype(np.float64).mean(0)
    m = np.array([[s, 0.0, float(c[0]) * (1.0 - s)],
                  [0.0, s, float(c[1]) * (1.0 - s)]], np.float64)
    return cv2.warpAffine(np.ascontiguousarray(keep, np.float32), m,
                          (keep.shape[1], keep.shape[0]),
                          flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


def _outline_without_hairline(face: Face, est, oval, xy: np.ndarray) -> np.ndarray:
    """
    Thay bán kính của những tia mang nhãn `hairline` bằng cầu nội suy từ hai mép da đo được.

    `contour` xếp chân tóc vào nhóm mép TIN ĐƯỢC nên `estimated_full` lấy nguyên bán kính chân
    tóc ở cung trán/thái dương. Hệ quả không nằm ở chỗ đường vẽ xấu, mà ở chỗ line handle của
    MLS đứng trên khối tóc rồi nhận đúng biên độ tính cho da: tóc bị kéo theo, và chỗ nối
    chân-tóc ↔ silhouette-da thành một bậc thang bán kính — hình dạng «lõm» mà Đại ca thấy.

    Cầu nội suy (thay vì bám oval giải phẫu) vì mặt là bề mặt liền: hai mép da hai bên cung tóc
    gần cùng bán kính, còn oval nằm sâu trong mép thật tới ~40% ở má xa. Sàn vẫn là oval để cây
    cầu không bao giờ chui vào trong hình giải phẫu.

    Ảnh tóc xoã có thể có tới 2/3 số tia là chân tóc; bắc cầu qua ngần ấy là bịa ra một khuôn
    mặt. Dưới `_HAIRLINE_MIN_KEEP` tia đo được thì trả nguyên đường cũ — thà giữ bệnh còn hơn
    đổi nó lấy một khuôn mặt tưởng tượng.
    """
    from . import contour as _contour

    edges = list(est.edge)
    keep = np.array([e != _contour.EDGE_HAIRLINE for e in edges], bool)
    if keep.all() or int(keep.sum()) < _HAIRLINE_MIN_KEEP:
        return xy
    theta = np.asarray(est.theta, np.float64)
    r = np.asarray(est.radius_ipd, np.float64)
    r_oval = np.asarray(oval.radius_ipd, np.float64)
    if len(theta) != len(r) or len(r_oval) != len(r):
        return xy
    bridged = _contour._bridge_gaps(np.where(keep, r, np.nan), keep)
    r_new = np.where(keep, r, np.maximum(np.nan_to_num(bridged, nan=0.0), r_oval))
    # Gốc tia trong không gian mặt chuẩn suy ngược từ chính đường cũ: mọi đỉnh nằm trên tia
    # `origin + (cos, sin)·r`, nên trung vị của `uv − dir·r` là gốc đó, không cần đọc trường
    # riêng của ContourSet (thứ có thể đổi tên mà không ai báo).
    d = np.stack([np.cos(theta), np.sin(theta)], axis=1)
    uv = face.to_canonical(np.asarray(xy, np.float64))
    origin = np.median(uv - d * r[:, None], axis=0)
    return np.asarray(face.from_canonical(origin[None, :] + d * r_new[:, None]), np.float32)


def _estimated_outline_curve(face: Face, mc: MaskCache) -> np.ndarray | None:
    """48 knot của silhouette ước lượng, memo theo chính `MaskCache` của ảnh."""
    try:
        from . import contour

        cset = mc._memo(
            "reshape:estimated_contour",
            lambda: contour.extract(mc.bgr, face, cache=mc),
        )
        full = np.asarray(cset.estimated_full.points_xy, np.float32)
        if len(full) < 24 or not np.isfinite(full).all():
            return None
        full = _outline_without_hairline(face, cset.estimated_full,
                                         cset.anatomical_oval, full)
        # 48 knot × 2 midpoint/đoạn + 32 mẫu cage = 128 control: đủ dày để line trơn,
        # vẫn dưới ngân sách 149 và không biến 192 tia của model thành 192 pin MLS.
        if len(full) % 48 == 0:
            # Rút 192→48 bằng cách lấy mỗi tia thứ tư là giảm mẫu KHÔNG lọc: răng cưa của mask
            # bị gập ngược thành gợn tần số thấp ngay trên đường kéo, và gợn đó thì không bộ
            # làm mượt nào phía sau gỡ được nữa. Trung bình từng nhóm 4 tia trước khi rút.
            grp = len(full) // 48
            return np.asarray(full.reshape(48, grp, 2).mean(axis=1), np.float32)
        # `contour.extract` luôn trả 192 tia nên nhánh dưới hầu như không chạy; giữ nó vì nếu có
        # ngày ai gọi `extract(n_rays=…)` không chia hết 48 thì `reshape` sẽ ném, và cú ném đó
        # rơi vào `except` bên dưới rồi trả None IM LẶNG — nhóm outline mất đường viền mà không
        # một dòng log nào. Đường lùi tường minh rẻ hơn nhiều so với buổi đi tìm cái hỏng câm đó.
        take = np.linspace(0, len(full), 48, endpoint=False).astype(np.int32)
        return np.asarray(full[take], np.float32)
    except Exception:
        # Thiếu model hoặc contour lỗi: lùi về oval giải phẫu. Reshape vẫn phải hoạt động;
        # metadata/QA sẽ thấy line không bám da, nhưng người dùng không nhận một ảnh trắng.
        return None


def _face_boundary_polyline(face: Face, mc: MaskCache) -> np.ndarray | None:
    """
    Đa giác mép da thật `contour.face_boundary` cho `anatomy.build` — CÙNG lần `contour.extract`
    (cùng khoá memo) với `_estimated_outline_curve`, nên hai lớp neo viền và line silhouette
    không bao giờ đến từ hai contour khác nhau, và ảnh đã trả tiền model một lần thì thôi.

    Trả None khi thiếu model/contour vỡ — người gọi lùi về oval thô, không ném (cùng hợp đồng
    với `_estimated_outline_curve`).
    """
    if mc is None:
        return None
    try:
        from . import contour

        cset = mc._memo(
            "reshape:estimated_contour",
            lambda: contour.extract(mc.bgr, face, cache=mc),
        )
        b = np.asarray(cset.face_boundary.points_xy, np.float32)
        if len(b) < 24 or not np.isfinite(b).all():
            return None
        return b
    except Exception:
        return None


def _rigidify_iris_field(dx: np.ndarray, dy: np.ndarray, face: Face,
                         sides: tuple[str, ...] = ("l", "r"),
                         box: tuple[int, int, int, int] | None = None,
                         frame: tuple[int, int] | None = None,
                         ) -> tuple[np.ndarray, np.ndarray]:
    """
    Chiếu field trong từng iris về phép rigid gần nhất, rồi nối trơn ra field gốc.

    Đây không phải mask "dập về 0": mắt vẫn dịch và xoay đúng theo slider. Ta chỉ bỏ shear và
    scale không đều — hai thành phần biến con ngươi tròn thành ellipse. Line handles canh nguồn
    giải phẫu, còn phép chiếu này canh phần raster nằm giữa các sample của lưới MLS.

    `dx`/`dy` được phép là MẢNH đã cắt theo `box = (y0, y1, x0, x1)` của khung `frame = (h, w)`.
    MỌI PHÉP TÍNH VẪN CHẠY TRÊN TOẠ ĐỘ CỦA KHUNG ĐẦY ĐỦ; `box` chỉ đổi cách đánh chỉ số vào
    mảng. Đó là điều kiện để kết quả trùng bit: `src_c`, `dst_c` là trung bình cộng, và trung
    bình của toạ độ đã trừ đi một hằng số KHÔNG bằng trung bình rồi trừ hằng số ấy — hai vế lệch
    nhau ở chữ số cuối của float64. Trượt một ULP ở đây là một pixel khác đi trong mống mắt.

    Cửa lui: nếu một cửa sổ iris nào đó thò ra ngoài `box` (không xảy ra với hộp hàng rào — hộp
    rộng hơn viền mặt 0,75 IPD còn cửa sổ iris chỉ 0,16 IPD — nhưng "không xảy ra" là loại giả
    định phải có lưới an toàn), hàm trải mảnh về khung đầy đủ và chạy đúng đường cũ.
    """
    if box is not None and frame is not None:
        by0, by1, bx0, bx1 = box
        fh, fw = int(frame[0]), int(frame[1])
        if _iris_windows_inside(face, sides, box, (fh, fw)):
            return _rigidify_iris_core(dx, dy, face, sides, (bx0, by0), (fh, fw))
        # Cửa lui: trải về khung đầy đủ, chạy đúng đường cũ, rồi cắt lại.
        full_x = np.zeros((fh, fw), np.float32)
        full_y = np.zeros((fh, fw), np.float32)
        full_x[by0:by1, bx0:bx1] = dx
        full_y[by0:by1, bx0:bx1] = dy
        wide_x, wide_y = _rigidify_iris_core(full_x, full_y, face, sides, (0, 0), (fh, fw))
        return (np.ascontiguousarray(wide_x[by0:by1, bx0:bx1]),
                np.ascontiguousarray(wide_y[by0:by1, bx0:bx1]))
    return _rigidify_iris_core(dx, dy, face, sides, (0, 0), dx.shape[:2])


def _iris_window_bounds(face: Face, sides: tuple[str, ...]
                        ) -> tuple[float, float, float, float]:
    """Hộp bao TOÀN BỘ vùng mà `_rigidify_iris_core` có thể chạm tới, toạ độ khung đầy đủ."""
    centres = {
        "r": np.asarray(face.pts[468:473].mean(0), np.float64),
        "l": np.asarray(face.pts[473:478].mean(0), np.float64),
    }
    radius = max(float(face.iris_r_px), 2.0)
    feather = max(float(face.ipd) * 0.06, 3.0)
    # `target_centre` lệch khỏi `centre` không quá biên độ dịch chuyển của chính field; lấy
    # thẳng bán kính iris làm trần cho phần lệch đó là thừa thãi an toàn ở mọi slider hợp lệ.
    reach = radius + feather + radius + 2.0
    xs, ys = [], []
    for s in sides:
        c = centres.get(s)
        if c is None:
            continue
        xs += [c[0] - reach, c[0] + reach]
        ys += [c[1] - reach, c[1] + reach]
    if not xs:
        return 0.0, 0.0, 0.0, 0.0
    return min(xs), max(xs), min(ys), max(ys)


def _iris_windows_inside(face: Face, sides: tuple[str, ...],
                         box: tuple[int, int, int, int],
                         frame: tuple[int, int]) -> bool:
    """True nếu mọi cửa sổ iris nằm trọn trong `box` (hoặc bị chính mép ảnh cắt như bản cũ)."""
    y0, y1, x0, x1 = box
    fh, fw = frame
    lo_x, hi_x, lo_y, hi_y = _iris_window_bounds(face, sides)
    return (x0 <= max(0.0, lo_x) and hi_x <= min(float(fw), x1)
            and y0 <= max(0.0, lo_y) and hi_y <= min(float(fh), y1))


def _rigidify_iris_core(dx: np.ndarray, dy: np.ndarray, face: Face,
                        sides: tuple[str, ...],
                        origin: tuple[int, int],
                        frame: tuple[int, int],
                        ) -> tuple[np.ndarray, np.ndarray]:
    """Phần việc thật. `origin = (ox, oy)` là góc trên-trái của mảnh trong khung `frame=(h, w)`."""
    ox, oy = int(origin[0]), int(origin[1])
    h, w = int(frame[0]), int(frame[1])
    out_x, out_y = dx.copy(), dy.copy()
    centres = {
        "r": np.asarray(face.pts[468:473].mean(0), np.float64),
        "l": np.asarray(face.pts[473:478].mean(0), np.float64),
    }
    radius = max(float(face.iris_r_px), 2.0)
    # Dải nối rộng nhưng KHÔNG làm yếu field: nó pha giữa field gốc và phép rigid gần nhất.
    # Vì hai field đã gần nhau, 0.06 IPD đủ tránh gradient gắt mà không ghì chuyển động mí.
    feather = max(float(face.ipd) * 0.06, 3.0)
    outer = radius + feather

    for side in sides:
        centre = centres.get(side)
        if centre is None:
            continue

        # Fit phép rigid CHỈ từ iris nguồn. Sau đó mới kéo vùng áp dụng thành một capsule quét
        # từ tâm nguồn tới tâm đích. Nếu chỉ rigid quanh tâm nguồn, stationary-velocity flow
        # sẽ đưa iris ra khỏi vòng đó sau vài bước; các bước sau lại lấy mẫu field mềm bên ngoài
        # và shear quay trở lại dù đầu vào ban đầu hoàn toàn rigid.
        fx0 = max(0, int(np.floor(centre[0] - radius - 1)))
        fx1 = min(w, int(np.ceil(centre[0] + radius + 1)))
        fy0 = max(0, int(np.floor(centre[1] - radius - 1)))
        fy1 = min(h, int(np.ceil(centre[1] + radius + 1)))
        if fx1 - fx0 < 3 or fy1 - fy0 < 3:
            continue

        fyy, fxx = np.mgrid[fy0:fy1, fx0:fx1].astype(np.float64)
        core = np.hypot(fxx - centre[0], fyy - centre[1]) <= radius
        if int(core.sum()) < 6:
            continue
        src = np.stack([fxx[core], fyy[core]], axis=1)
        dst = src + np.stack([
            out_x[fy0 - oy:fy1 - oy, fx0 - ox:fx1 - ox][core],
            out_y[fy0 - oy:fy1 - oy, fx0 - ox:fx1 - ox][core],
        ], axis=1)
        src_c, dst_c = src.mean(axis=0), dst.mean(axis=0)
        u, _, vt = np.linalg.svd((src - src_c).T @ (dst - dst_c))
        rot = u @ vt
        if np.linalg.det(rot) < 0.0:
            u[:, -1] *= -1.0
            rot = u @ vt

        centre_delta = (centre - src_c) @ rot + dst_c - centre
        target_centre = centre + centre_delta
        x0 = max(0, int(np.floor(min(centre[0], target_centre[0]) - outer - 1)))
        x1 = min(w, int(np.ceil(max(centre[0], target_centre[0]) + outer + 1)))
        y0 = max(0, int(np.floor(min(centre[1], target_centre[1]) - outer - 1)))
        y1 = min(h, int(np.ceil(max(centre[1], target_centre[1]) + outer + 1)))
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float64)

        # Khoảng cách tới đoạn tâm nguồn→đích, không phải chỉ tới tâm nguồn. Với translation
        # thuần, mọi hạt của iris ở mọi thời điểm tích phân đều nằm trong capsule này.
        seg = target_centre - centre
        seg2 = float(seg @ seg)
        if seg2 > 1e-9:
            along = np.clip(((xx - centre[0]) * seg[0] +
                             (yy - centre[1]) * seg[1]) / seg2, 0.0, 1.0)
            near_x = centre[0] + along * seg[0]
            near_y = centre[1] + along * seg[1]
            dist = np.hypot(xx - near_x, yy - near_y)
        else:
            dist = np.hypot(xx - centre[0], yy - centre[1])

        grid = np.stack([xx, yy], axis=-1)
        rigid = (grid - src_c) @ rot + dst_c - grid
        blend = np.clip((outer - dist) / max(outer - radius, 1e-6), 0.0, 1.0)
        blend = blend * blend * (3.0 - 2.0 * blend)
        # `x0..y1` là toạ độ KHUNG ĐẦY ĐỦ (mọi phép tính ở trên đều vậy); chỉ khi đánh chỉ số
        # vào mảng mới trừ đi góc của mảnh.
        sx = out_x[y0 - oy:y1 - oy, x0 - ox:x1 - ox]
        sy = out_y[y0 - oy:y1 - oy, x0 - ox:x1 - ox]
        sx[:] = sx * (1.0 - blend) + rigid[..., 0] * blend
        sy[:] = sy * (1.0 - blend) + rigid[..., 1] * blend
    return out_x.astype(np.float32), out_y.astype(np.float32)


#: Bậc lượng tử của bề rộng dải vật-cầm, IPD. Vòng kín chỉ chạy lại khi L đổi BẬC — trong một
#: cú kéo slider, edge_amp đổi vài phần nghìn IPD mỗi khung mà đổi bậc thì hiếm, nên chi phí
#: `_ramp` full-res (đo 13.1 ms @1600px) + verify det@900 (9 ms) được trả MỘT lần mỗi bậc thay
#: vì mỗi khung. Lượng tử LÀM TRÒN LÊN — dải chỉ được rộng hơn mức vòng kín đòi, không hẹp hơn.
OCCL_L_STEP = 0.02


def _occlusion_keep(shape: tuple[int, int], face: Face, t: EngineTuning,
                    mc: MaskCache, fx: np.ndarray, fy: np.ndarray,
                    group: str, box: tuple[int, int, int, int] | None = None
                    ) -> tuple[np.ndarray | None, dict | None]:
    """
    Trọng số vật-cầm cho MỘT nhóm slider, bề rộng dải chọn bằng VÒNG KÍN — xem
    `OCCL_FEATHER_START`. Trả (occ, ghi_chú); (None, None) khi ảnh không có vật.

    `fx`, `fy` là trường ĐÃ nhân keep của nhóm — |d| tại mép vật phải đo trên đúng thứ sắp
    được giao, không phải trường thô. Sàn ramp = 0.0 tuyệt đối: lõi vật đứng im từng bit
    (gate Đại ca duyệt 31/07); hết 4 vòng chưa đạt margin thì vẫn giao dải rộng nhất và để
    hàng rào tô-pô (thoái lui mềm việc 1) kẹp biên độ + BÁO qua `clamp_reason` — đúng vế
    "mức trần được kẹp + báo" của gate.

    CHI PHÍ SỐNG THEO `mc` (từ việc 4a cache này sống theo phiên): khoảng cách/vành mép tính
    một lần mỗi ảnh; ramp + verify tính một lần mỗi BẬC L (`OCCL_L_STEP`). Bên trong một bậc,
    biên độ chỉ nhích dưới một bậc lượng tử trong khi biên `GUARD_MARGIN` là 0.20 — và hàng
    rào tô-pô cuối vẫn kiểm TỪNG khung, nên nới cadence verify không mở cửa cho fold nào.
    """
    h, w = shape
    ipd = max(float(face.ipd), 1e-6)

    def _build():
        # Khoảng cách vật + vành mép chỉ phụ thuộc ẢNH — tính một lần, sống theo `mc` (từ
        # việc 4a mc sống theo phiên nên đây thực sự là một-lần-mỗi-ảnh, kể cả resize 512→khổ).
        d = protect.occlusion_distance(shape, face, mc, t)
        if d is None:
            return {"d": None}
        return {"d": d, "band": (d > 0.0) & (d <= 3.0 / ipd), "ramp": None, "decided": {}}

    try:
        st = mc._memo(f"reshape:occl_state:{h}x{w}", _build)
    except Exception:
        # Bộ dò vật hỏng không được làm hỏng bóp mặt — cùng hợp đồng với `_protect_weights`.
        return None, None
    if st["d"] is None:
        return None, None
    d_occ = st["d"]

    # `fx`/`fy` chỉ còn là MẢNH TRONG HỘP hàng rào (xem `_fade_field`). Ngoài hộp chúng bằng
    # đúng 0.0, nên:
    #   · `max` trên vành mép: phần ngoài hộp đóng góp toàn số 0, mà `hypot ≥ 0` — bỏ chúng đi
    #     thì `max` không đổi, TRỪ khi vành mép nằm TRỌN ngoài hộp; lúc đó bản cũ ra 0.0 và
    #     nhánh `else` dưới đây cũng ra 0.0.
    #   · vòng kín quyết định `L` thì CẦN trường cỡ đầy đủ, vì nó thu về lưới chuẩn 900 và
    #     phép thu đó đọc cả khung. Trải mảnh về khung đầy đủ ở đúng nhánh đó — nó chỉ chạy khi
    #     ảnh CÓ vật cầm VÀ bậc `L` đổi, tức vài lần mỗi ảnh chứ không mỗi khung.
    y0, y1, x0, x1 = box if box is not None else (0, h, 0, w)
    band = st["band"][y0:y1, x0:x1]
    edge_amp = (float(np.hypot(fx[band], fy[band]).max()) / ipd) if band.any() else 0.0
    L0 = max(OCCL_FEATHER_START * edge_amp, OCCL_FEATHER_MIN)
    lq = float(np.ceil(L0 / OCCL_L_STEP) * OCCL_L_STEP)

    got = st["decided"].get((group, lq))
    if got is None:
        # det đo ở LƯỚI CHUẨN 900 — cùng khổ, cùng biên với `topology_guard`, để quyết định
        # không đổi theo độ phân giải render.
        k = GUARD_PX / max(h, w)
        sw, sh = max(int(round(w * k)), 16), max(int(round(h * k)), 16)
        sx = np.arange(sw, dtype=np.float32)[None, :]
        sy = np.arange(sh, dtype=np.float32)[:, None]
        # (PERF 27/08, TRÙNG BIT) Bản cũ mỗi vòng dựng ramp CẢ KHUNG rồi nhân `full_x * occ`
        # cả khung — ở 60 MP đó là ~5 lượt quét 240 MB cho mỗi vòng, trong khi ngoài hộp
        # `fx`/`fy` bằng ĐÚNG 0.0 nên tích ngoài hộp đã biết trước là +0.0 (occ ∈ [0, 1] và
        # 0.0 · số không âm hữu hạn = +0.0 — đúng bằng số 0 mà `np.zeros` đã trải sẵn).
        # Nay: ramp chỉ tính TRONG HỘP (`_ramp` thuần elementwise nên cắt lát giao hoán với
        # phép tính, từng bit), nhân trong hộp thẳng vào hai đệm cả-khung dựng MỘT lần.
        # Mảng đưa vào `cv2.resize` vì thế TRÙNG BIT với `full_x * occ` của bản cũ — cùng
        # phép đo, chỉ bỏ các phép nhân có kết quả biết trước.
        prod_x = np.zeros((h, w), np.float32)
        prod_y = np.zeros((h, w), np.float32)
        d_box = d_occ[y0:y1, x0:x1]
        L = lq
        converged = False
        iters = 0
        for i in range(OCCL_FEATHER_ITERS):
            iters = i + 1
            occ_box = protect._ramp(d_box, 0.0, L)
            np.multiply(fx, occ_box, out=prod_x[y0:y1, x0:x1])
            np.multiply(fy, occ_box, out=prod_y[y0:y1, x0:x1])
            px = cv2.resize(prod_x, (sw, sh), interpolation=cv2.INTER_LINEAR) * k
            py = cv2.resize(prod_y, (sw, sh), interpolation=cv2.INTER_LINEAR) * k
            det = protect.jacobian_det(sx + px, sy + py)
            if float(det.min()) >= GUARD_MARGIN:
                converged = True
                break
            L *= OCCL_FEATHER_GROW
        got = {"L_ipd": round(L, 4), "iters": iters, "converged": bool(converged)}
        st["decided"][(group, lq)] = got

    L_final = got["L_ipd"]
    ramp = st["ramp"]
    if ramp is None or ramp[0] != L_final:
        # MỘT Ô ramp, không phải dict lớn dần: mỗi ô là một mặt phẳng float cỡ ảnh (6.8 MB
        # @1600px) — giữ "vài cái gần đây" là cách chắc nhất ăn hết RAM khi chỉnh lô ảnh.
        st["ramp"] = (L_final, protect._ramp(d_occ, 0.0, L_final))
        ramp = st["ramp"]
    note = {"edge_amp_ipd": round(edge_amp, 4), "L_ipd": L_final,
            "iters": got["iters"], "converged": got["converged"]}
    # Trả ramp CỠ ĐẦY ĐỦ, người gọi tự cắt mảnh (cắt là view, không tốn byte nào). Bản trước trả
    # sẵn mảnh trong hộp — gọn hơn, nhưng ĐUÔI TRƯỜNG sống NGOÀI hộp và nó cũng phải né vật cầm,
    # nếu không thì cái bàn tay đưa lên mặt lại trôi theo và gate «lõi vật 0,00 px» gãy im lặng.
    return ramp[1], note


def _grouped_protected_displacement(shape: tuple[int, int], face: Face,
                                    p: ReshapeParams, t: EngineTuning,
                                    mc: MaskCache, *, gpu: bool = False, face_size_local: bool = False,
                                    headpose_canonical: bool = False, tail_subject: bool = False,
                                    eye_exact: bool = False
                                    ) -> tuple[np.ndarray, np.ndarray, list[dict]]:
    """
    Cộng field đã bảo vệ RIÊNG của từng vùng. Ảnh chưa bị lấy mẫu ở đây.

    Khác biệt quyết định với cực đại mask cũ: Mouth không còn mượn vùng được phép của Face để
    kéo cằm, Eyes không còn mượn vùng Nose để kéo má. Đây là phép gần đúng theo NHÓM của công
    thức đúng hoàn toàn "mỗi slider một field", nhưng chỉ cần tối đa năm lần MLS nhỏ.

    =============================================================================================
    CHỈ TÍNH TRONG HỘP QUANH MẶT — và vì sao ảnh ra vẫn TRÙNG KHÍT từng bit
    =============================================================================================
    Hàng rào nền `fade` bằng **đúng 0.0** ở mọi nơi cách viền mặt quá `warp_fade_out`. Ở đó:

        dx · fade  =  0.0            (0.0 nhân số hữu hạn nào cũng ra 0.0)
        0.0 · keep · occ  =  0.0     (mọi lớp mặt nạ sau đó)
        total += 0.0                 (không đổi một bit nào của số hạng đang có)
        ix + 0.0  =  ix              (đúng với mọi float32 hữu hạn)

    Nên vòng lặp chỉ chạy TRONG hộp `fade > 0`, còn ngoài hộp thì ánh xạ đồng nhất được tô một
    lần. Đây không phải xấp xỉ và cũng không phải "bỏ bớt bước": cùng số phép nhân có ý nghĩa,
    chỉ bỏ những phép mà kết quả đã biết trước là 0. Đo trên ảnh bán thân: hộp chiếm 35 % khung
    hình, tức 65 % số pixel trước đây được nhân với 0 rồi cộng vào một mảng zero.

    MỘT NGOẠI LỆ TỪ 04/08 — ĐUÔI TRƯỜNG SỐNG NGOÀI HỘP. `_tail_extension` nối dài trường ra tận
    `TAIL_FADE_OUT_IPD` (1,90 IPD) để tóc và ngón tay đi theo mặt thay vì bị xé; phần đó CỐ Ý
    khác 0 ngoài hộp `fade`. Câu "ngoài hộp là ánh xạ đồng nhất" ở trên chỉ còn đúng cho phần
    LÕI. Hộp vẫn giữ nguyên vai trò của nó: mọi mặt nạ bảo vệ, vòng kín vật cầm và phép rigid
    mống mắt vẫn chỉ tính trong hộp — đuôi không kéo theo một phép nào trong số đó ra ngoài.

    HAI CHỖ CỐ Ý KHÔNG CẮT, vì cắt sẽ đổi ảnh:
      · `cv2.resize` lưới MLS → khổ ảnh. Nhân bicubic đọc 4×4 hàng xóm và tỉ lệ phóng suy từ
        KHỔ ĐÍCH, nên "phóng thẳng vào hộp" là một phép khác, không phải phép cũ bị cắt.
      · `_lowpass_keep` của nhóm `face_scale`. Nó là một Gaussian bán kính 0,14 IPD (kernel 393
        px ở 45 MP); làm mờ trong hộp rồi lấy phần giữa thì mép hộp lấy `BORDER_REPLICATE` thay
        cho dữ liệu thật. Nhóm này nhận `keep` cỡ đầy đủ rồi mới cắt.
    """
    p = normalize_params(p)
    h, w = shape
    ix = np.arange(w, dtype=np.float32)[None, :]
    iy = np.arange(h, dtype=np.float32)[:, None]

    # ── HÀNG RÀO RỘNG KHI CÓ SLIDER TOÀN CỤC ĐANG BẬT ────────────────────────────────────
    #
    # Đại ca 04/08: kéo MỘT MÌNH `Face Size = −100` là quanh vành tai và tóc mai hiện một vệt
    # bóng smear. Evoto cùng tham số thì sạch.
    #
    # Vì sao riêng nhóm này: trường của `face_size` là phép giãn ĐỀU dựng thẳng bằng công thức
    # (`_face_scale_grid`) — nó KHÔNG tự tắt theo khoảng cách như trường MLS của các nhóm khác.
    # Nên với nó, hàng rào hình học 0.75 IPD chính là thứ ràng buộc: vành tai và sợi tóc mai nằm
    # VẮT NGANG cái vành tắt đó, đầu trong co lại gần đủ còn đầu ngoài đứng yên, và một sợi tóc
    # bị kéo lệch giữa hai đầu của chính nó thì mắt đọc ra là bóng ma.
    #
    # ĐÂY KHÔNG MÂU THUẪN với kết quả âm đã ghi ở `OUTLINE_SMOOTH_IPD` («nới hàng rào: 0 tác
    # dụng»). Kết quả đó đúng cho nhóm VIỀN, nơi trường MLS đã tự chết ở ~160 px — trước hàng
    # rào — nên nới hàng rào chỉ là nhân thêm số 0. Hai nhóm, hai thứ ràng buộc khác nhau.
    #
    # Nới cho CẢ LƯỢT chứ không riêng nhóm: hộp cắt là dùng chung cho mọi nhóm, và tách hai hộp
    # là thêm một chỗ cho hai nhánh trôi khỏi nhau. Các nhóm khác không đổi một pixel nào vì
    # trường của chúng vốn đã bằng 0 ở vùng vừa mở thêm — đúng bằng phép đo âm nói trên.
    if float(getattr(p, "face_size", 0.0) or 0.0) != 0.0:
        t = dataclasses.replace(
            t,
            warp_fade_in=max(float(t.warp_fade_in), GLOBAL_FADE_IN_IPD),
            warp_fade_out=max(float(t.warp_fade_out), GLOBAL_FADE_OUT_IPD),
        )
    fade, box = _fade_field((h, w), face, t)
    by0, by1, bx0, bx1 = box
    total_x = np.zeros((by1 - by0, bx1 - bx0), np.float32)
    total_y = np.zeros((by1 - by0, bx1 - bx0), np.float32)

    groups = _group_params(p)
    outline_curve = None
    # CHỈ nhóm `outline` còn cần đường viền ước lượng. `face_scale` từng cần nó (nó giải bằng
    # line handle trên chính đường viền) nhưng từ 31/07 nó tính bằng công thức — xem
    # `_face_scale_grid`. Để nguyên điều kiện cũ thì kéo MỘT MÌNH Face Size vẫn gọi
    # `contour.extract`, tức trả tiền cho một model không ai đọc kết quả.
    if any(name == "outline" for name, _, _ in groups):
        outline_curve = _estimated_outline_curve(face, mc)
    # Mép da thật cho các nhóm giải bằng `anatomy.build` (nose/layout/other): neo viền FRAME
    # phải đứng trên silhouette thật, không phải oval mesh thụt 0.36–0.48 IPD — xem
    # `anatomy._outline_projection`. Chỉ lấy khi có nhóm cần, cùng lý do tiết kiệm ở trên;
    # cùng một lần `contour.extract` với `outline_curve` nên nhóm outline đang bật thì thêm
    # boundary là 0 chi phí model.
    boundary_xy = None
    # Nhóm Eyeball Size cũng không đọc biên (dựng bằng công thức trong khe mi) — không để riêng
    # nó kéo `contour.extract` chạy khi người dùng chỉ kéo thanh này.
    if any(name not in _CURVE_GROUPS and name not in EYEBALL_GROUPS for name, _, _ in groups):
        boundary_xy = _face_boundary_polyline(face, mc)

    details = []
    occ_tail = None
    # Hai đệm cả-khung cho phép phóng lưới thô → khổ ảnh, cấp MỘT lần rồi tái dùng giữa các
    # nhóm (PERF 27/08): `cv2.resize` ghi đè trọn đệm nên giá trị từng nhóm trùng bit với bản
    # cấp-mới; `dx`/`dy` bên dưới là mảng MỚI (kết quả nhân với hàng rào) nên không nhóm nào
    # giữ tham chiếu vào đệm sang vòng sau. Cấp lười — cú kéo chỉ-headpose không trả 2×240 MB.
    dem_rx = dem_ry = None
    # ── TƯ THẾ ĐẦU CỘNG VÀO MỘT TỔNG RIÊNG ───────────────────────────────────────────────────
    # Để nó KHÔNG đi qua đuôi khuếch tán, rồi nhập lại vào tổng chung ngay sau đó — ảnh vẫn chỉ
    # được lấy mẫu ĐÚNG MỘT LẦN.
    #
    # Cấp phát LƯỜI: ở 45 MP mỗi mảng cỡ hộp có thể tới ~180 MB. Dựng sẵn ở đây là bắt MỌI cú
    # kéo trả tiền RAM cho một nhóm mà chín mươi phần trăm thời gian bằng 0.
    head_x = head_y = None
    scale_x = scale_y = None  # v5 only: keep Face Size support independent of every other group.
    rest_active = False
    # Có nhóm nào KHÁC Eyeball Size góp trường không — quyết định Eyeball Size lấy mẫu thẳng
    # trên lưới pixel (một mình nó) hay trên ánh xạ ĐÃ RÀO của phần còn lại (`_eyeball_on_rest`).
    rest_any = False
    eyeball_later = []
    for name, gp, low_x, low_y, controls in _group_grid_fields(
            shape, face, p, t, outline_curve, boundary_xy, gpu=gpu, eye_exact=eye_exact):
        if name in EYEBALL_GROUPS:
            # EYEBALL SIZE ĐI SAU CÙNG, và HỢP chứ không cộng: trường của nó dựng ở vị trí NGUỒN
            # của mống mắt và bờ mi, nên phải lấy mẫu tại điểm nguồn mà MỌI nhóm khác đã chỉ ra
            # — tức phải chờ ánh xạ của chúng lắp xong (lõi + đuôi + tư thế đầu). Lý do và số đo
            # ở `_eyeball_on_rest`. Giữ chỗ trong `details` để thứ tự hàng metadata không đổi.
            eyeball_later.append((name, gp, len(details)))
            details.append(None)
            continue
        # Tư thế đầu dùng hàng rào RIÊNG, hẹp hơn hẳn — xem `HEAD_FADE_OUT_IPD`, con số đó đo
        # từ bản đồ nhiệt của chính Evoto chứ không chọn theo cảm tính.
        f = _head_fade_field((h, w), face, box) if name == "headpose" else fade
        gate = None
        if low_x is None:
            # ĐƯỜNG B của Tư thế đầu: nhóm này KHÔNG có lưới thô, nó dựng thẳng ở khổ đầy đủ và
            # trả về mảng ĐÃ CẮT theo đúng cái hộp này. Cờ hiệu `None` đặt ở `_group_grid_fields`.
            # Hàng rào `f` vẫn nhân ĐÚNG CHỖ CŨ, đúng mảng đã cắt hộp — bất biến "một trường, một
            # phép cộng, một lần `cv2.remap`" không xê dịch một ký tự nào từ dòng `amp` trở xuống.
            hp = _headpose_raster_field((h, w), face, gp, box)
            if hp is None:
                # Ba thanh làm tròn về 0 góc, hoặc hộp rỗng. Đóng góp bằng 0 — bỏ hẳn lượt này
                # chứ không cấp phát hai mảng 0 cỡ hộp (98 MB ở 45 MP để cộng số không).
                details.append({"name": name, "controls": 0, "requested_amplitude": 0.0,
                                "solver": "tam_giac_dich", "tris_visible": 0})
                continue
            dx, dy = hp[0] * f, hp[1] * f
            gate = hp[2]
        else:
            if dem_rx is None:
                dem_rx = np.empty((h, w), np.float32)
                dem_ry = np.empty((h, w), np.float32)
            cv2.resize(low_x, (w, h), dst=dem_rx, interpolation=cv2.INTER_CUBIC)
            cv2.resize(low_y, (w, h), dst=dem_ry, interpolation=cv2.INTER_CUBIC)
            dx = dem_rx[by0:by1, bx0:bx1] * f
            dy = dem_ry[by0:by1, bx0:bx1] * f
        # `max` chỉ trong hộp: ngoài hộp `hypot` bằng đúng 0.0 và `hypot ≥ 0` ở mọi nơi, nên
        # bỏ chúng không đổi được giá trị lớn nhất.
        amp = float(np.hypot(dx, dy).max()) / max(float(face.ipd), 1e-6)
        if name == "headpose":
            # TƯ THẾ ĐẦU KHÔNG ĐI QUA LỚP BẢO VỆ NÀO — và đây là điểm khác biệt cốt lõi của nó.
            #
            # Mọi lớp trong `protect` sinh ra cho slider kéo MỘT CỤM: chúng ghim những phần
            # KHÔNG thuộc cụm đó lại. Xoay đầu thì cả hộp sọ là một khối cứng — mống mắt, răng,
            # tai, tóc đều phải đi theo. Để nguyên lớp bảo vệ thì mống mắt bị ghim HARD về 0
            # trong khi mi mắt quanh nó dịch tới 64 px: nhãn cầu bị xé, đo bằng mắt thấy ngay
            # hai hốc đen (ảnh thử 04/08).
            #
            # Cái giữ cho nền đứng yên vẫn còn nguyên và nằm ở chỗ khác: `fade` nhân ngay dưới
            # đây, và riêng nhóm này là hàng rào HẸP `HEAD_FADE_OUT_IPD` (0,18 IPD, bám sát viền
            # oval) chứ không phải hàng rào chung, cộng với việc nó KHÔNG đi qua đuôi khuếch tán.
            # Vật cầm cũng vẫn được né, vì `_occlusion_keep` chạy SAU khối này cho mọi nhóm.
            keep = np.float32(1.0)
        elif name == "face_scale":
            # Lọc thông thấp cần khung ĐẦY ĐỦ — xem khối ghi chú ở đầu hàm. Kéo về hình học ĐÍCH
            # chạy ngay sau nó, trên cùng khung đầy đủ, rồi mới cắt hộp.
            # Thứ tự này KHÔNG phải vì phép đồng dạng lấy mẫu ra ngoài hộp: `_pullback_keep` trả
            # `keep` nguyên vẹn ở dấu THU (`a <= 1e-9`), còn ở dấu PHÓNG `M⁻¹y = c + (y−c)/(1+a)`
            # nằm trên đoạn nối `c` với `y`, mà hộp là hình chữ nhật chứa `c`, nên phép lấy mẫu
            # không ra khỏi hộp. Nó chỉ là hệ quả của việc `keep` vốn đã ở khung đầy đủ.
            keep = _pullback_keep(
                _lowpass_keep(
                    _protect_weights((h, w), face, gp, t, mc, disp_ipd=amp),
                    face, t, mc, amp,
                ), face, gp,
            )[by0:by1, bx0:bx1]
        else:
            keep = _protect_weights((h, w), face, gp, t, mc, disp_ipd=amp, box=box)
        field_x, field_y = dx * keep, dy * keep
        # ── VẬT CẦM: nhân SAU mọi lớp bảo vệ, vì vòng kín phải đo det trên trường sẽ giao ──
        occ_full, occ_note = _occlusion_keep((h, w), face, t, mc, field_x, field_y, name,
                                             box=box)
        if occ_full is not None:
            occ = occ_full[by0:by1, bx0:bx1]
            field_x = field_x * occ
            field_y = field_y * occ
            # Ramp CHẶT NHẤT trong các nhóm sẽ đi tiếp sang đuôi trường. So bằng `is` trước:
            # các nhóm thường chốt cùng bậc `L` nên dùng CHUNG một mảng, và lúc đó `np.minimum`
            # cỡ khung là một lượt quét trả giá cho đúng 0 thông tin mới.
            if occ_tail is None or occ_tail is occ_full:
                occ_tail = occ_full
            else:
                occ_tail = np.minimum(occ_tail, occ_full)
        active = {
            key for key in anatomy.SPEC
            if float(getattr(gp, key, 0.0) or 0.0) != 0.0
        }
        # ── FACE SIZE KHÔNG ĐI QUA CHỐT CỨNG MỐNG MẮT ────────────────────────────────────────
        # `_rigidify_iris_field` sinh ra để chặn các slider MẮT bóp con ngươi thành hình bầu dục:
        # nó ép cả vùng mống mắt đi CỨNG, tức chỉ tịnh tiến, không phóng. Với `face_size` thì đó
        # là sai đề — phép đồng dạng biến hình TRÒN thành hình TRÒN theo định nghĩa, nên con ngươi
        # KHÔNG THỂ méo, và cái chốt an toàn ấy chỉ còn là vật cản: nó tước đúng phần PHÓNG mà
        # thanh này tồn tại để làm.
        #
        # Đo được (demo_train_36, face_size ±100, lệch khỏi đồng dạng lý tưởng): mống mắt 15,0%
        # trong khi biên độ đã ĐÚNG (9,4 px trên 9,4 px cần) — tức lệch về HƯỚNG, không phải độ
        # lớn, đúng chữ ký của một phép ép-đi-cứng. Bỏ chốt thì nó về cùng mức với môi và mũi.
        #
        # Ba khoá toàn cục còn lại VẪN qua chốt, và đó là cố ý: `feature_spacing` dời từng cụm
        # nên tịnh tiến là đúng; `midface_length` kéo giãn theo chiều dọc nên nó THẬT SỰ bóp được
        # con ngươi thành bầu dục; `symmetrize` thì mỗi bên một phép khác nhau. Chỉ `face_size`
        # là phép đồng dạng thuần.
        #
        if active & protect.IRIS_MASK_RELEASED and name != "face_scale":
            if name == "eyes_l":
                iris_sides = ("l",)
            elif name == "eyes_r":
                iris_sides = ("r",)
            else:
                iris_sides = ("l", "r")
            field_x, field_y = _rigidify_iris_field(
                field_x, field_y, face, iris_sides, box=box, frame=(h, w),
            )
        rest_any = True
        if name == "headpose":
            if head_x is None:
                head_x = np.zeros_like(total_x)
                head_y = np.zeros_like(total_y)
            head_x += field_x
            head_y += field_y
        elif name == "face_scale" and face_size_local:
            scale_x, scale_y = field_x, field_y
        else:
            total_x += field_x
            total_y += field_y
            rest_active = True
        row = {"name": name, "controls": int(controls),
               "requested_amplitude": round(amp, 5)}
        if name == "headpose":
            # BÁO RA ĐƯỜNG NÀO DỰNG KHUNG NÀY, chứ không để ai đoán từ tên file. Đi thẳng vào
            # `LAST_GUARD["reshape_groups"]`, nên nhìn metadata là biết.
            row["solver"] = "tam_giac_dich" if HEADPOSE_TAM_GIAC else "nghich_giai_tich"
            if gate is not None:
                # Hồ sơ CỔNG AN TOÀN của chính cú chạy này (`headpose.pose_gate`). `scale < 1.0`
                # nghĩa là cổng đã HẠ góc — đo lại 18/09/2026 ở trần hiện hành 2,5°: `scale` =
                # 1,00 trên cả 64 ca (4 ảnh × 8 cú × 2 khổ) và trên cả 80 ca của bảng hàng rào,
                # `bad_area` ≤ 0,00055 so với trần `headpose.GATE_AREA_FRAC` 0,025. Nên thấy số
                # khác 1,00 là ảnh đó lệch hẳn khỏi bộ demo, và `bad_area` nói lệch bao nhiêu.
                # [Bản trước ghi «chưa cắn lần nào ở 10°» — trần 10° đã bỏ từ 04/08; câu đó nói
                # về một engine không còn tồn tại.] `flip` phải luôn bằng 0; khác 0 là cổng đã bó
                # tay ở sàn 0,20. Ghim ở `tests/test_headpose_hop_dong.py`.
                #
                # `tris_visible` là số tam giác HIỆN, không phải TỔNG: lưới có 976 nhưng phần quay
                # lưng lại ống kính (silhouette xa, vành lỗ mũi) bị loại TRƯỚC khi vẽ. Đo được
                # 806–876 trên `demo_train_36` tuỳ cú kéo — số rơi khi mặt lắc gắt, và đó là
                # thông tin thật chứ không phải mất mát.
                row["tris_visible"] = int(gate.get("visible", 0))
                row["gate_scale"] = round(float(gate.get("scale", 1.0)), 3)
                row["gate_bad_area"] = round(float(gate.get("bad_area", 0.0)), 5)
                row["gate_flip"] = int(gate.get("flip", 0))
                row["covered_px"] = int(gate.get("covered", 0))
        if occ_note is not None:
            # BÁO RA chứ không âm thầm: UI/QA đọc `reshape_groups` trong LAST_GUARD thấy ngay
            # nhóm nào đang né vật, dải rộng bao nhiêu, vòng kín có hội tụ không.
            row["occlusion"] = occ_note
        details.append(row)

    # ── ĐUÔI: nối dài trường ra ngoài đầu, xem khối ghi chú ở `_tail_extension` ──────────────
    # Chạy TRƯỚC khi tô ánh xạ đồng nhất, vì nó cần trường THUẦN DỊCH CHUYỂN (không có toạ độ
    # lưới cộng vào) — cộng lưới trước rồi khuếch tán là khuếch tán cả một mặt phẳng nghiêng.
    #
    # HAI LƯỢT: tổng chung đi qua hàng rào chung, tư thế đầu đi qua hàng rào ngắn. `occ_tail`
    # truyền CHUNG cho cả hai — nó là ramp vật cầm chặt nhất trong MỌI nhóm, và tách nó ra là
    # đổi nghĩa gate «lõi vật cầm đứng im 0,00 px» mà không ai đo.
    # TƯ THẾ ĐẦU KHÔNG CÓ ĐUÔI. Đuôi sinh ra cho các slider GỌT VIỀN: thu hàm thì tóc sát mặt
    # phải đi theo chút đỉnh, không thì sinh vệt bóng ma ở mép tóc. Tư thế đầu ngược hẳn — bản đồ
    # nhiệt dựng từ video Đại ca quay ngày 04/08 cho thấy Evoto KHÔNG động một pixel nào ngoài
    # oval khuôn mặt, còn app mình thì vệt nóng chạy ra hai mảng tóc, xuống vai, ra cổ áo và tới
    # tận bàn tay. Chính cái đuôi này kéo nó ra đó.
    #
    # `HEAD_TAIL_FADE_*` vì thế thành đồ thừa, đã xoá. Bản trước em rút đuôi từ 1,90 xuống 1,20
    # IPD và tưởng thế là đủ — bản đồ nhiệt nói không: 1,20 IPD vẫn trùm trọn mái tóc.
    # Bản 8: đuôi bám CHỦ THỂ, phông xa đứng yên — xem `_tail_subject_fence`. Hàng rào ở CÙNG lưới
    # thô với `_tail_geometry` (đọc lại chính hình học ấy, trúng ô nhớ) nên nhân thẳng vào `w_out`.
    fence = None
    if rest_active and tail_subject:
        geo = _tail_geometry((h, w), face)
        if geo is not None:
            fence = _tail_subject_fence((h, w), face, t, mc, *geo[0].shape)
    tail = (_tail_extension(total_x, total_y, (h, w), box, face, occ_tail, subject=fence)
            if rest_active else None)

    # Nhập tư thế đầu vào tổng chung rồi buông ngay — xem ghi chú "cấp phát LƯỜI" ở trên.
    if head_x is not None:
        total_x += head_x
        total_y += head_y
        del head_x, head_y

    # Tô ánh xạ đồng nhất một lần rồi cộng phần lệch TRONG hộp. Ngoài hộp `total` bằng đúng 0.0
    # và `x + 0.0 == x`, nên kết quả trùng khít với `ix + total_x` cỡ đầy đủ của bản trước.
    mx = np.empty((h, w), np.float32)
    my = np.empty((h, w), np.float32)
    if tail is None:
        mx[:] = ix
        my[:] = iy
    else:
        # Đuôi phóng THẲNG vào mảng ánh xạ rồi mới cộng lưới toạ độ lên trên. Đường hiển nhiên
        # (phóng ra mảng tạm rồi `mx += tạm`) tốn thêm hai mảng cỡ khung và hai lượt quét ở đúng
        # chỗ đắt nhất của hàm; ở đây đuôi sống ngoài hộp lõi nên phép cộng buộc phải quét cả
        # khung — không có cách nào rẻ hơn ngoài việc gộp nó vào lượt quét đã phải trả.
        cv2.resize(tail[0], (w, h), dst=mx, interpolation=cv2.INTER_CUBIC)
        cv2.resize(tail[1], (w, h), dst=my, interpolation=cv2.INTER_CUBIC)
        mx += ix
        my += iy
    mx[by0:by1, bx0:bx1] += total_x
    my[by0:by1, bx0:bx1] += total_y

    if scale_x is not None:
        # Recipe v5: Face Size keeps its semantic/occlusion protection and silhouette delivery,
        # but its diffusion tail must not move background 1.9 IPD away. Give this group its own
        # compact support, leaving the shared tail of jaw/other sliders untouched. Full strength
        # through 0.12 IPD covers the expanded silhouette; smoothstep reaches zero by 0.45 IPD.
        # Keep legacy arithmetic completely unchanged when the versioned route is not selected.
        scale_tail = _tail_extension(scale_x, scale_y, (h, w), box, face, occ_tail)
        support, sb = _fade_field((h, w), face, dataclasses.replace(
            t, warp_fade_in=0.12, warp_fade_out=0.45))
        sy0, sy1, sx0, sx1 = sb
        for dest, field, component in ((mx, scale_x, 0), (my, scale_y, 1)):
            # Reuse the dead resize buffer; do not add two full-resolution allocations at export.
            if scale_tail is None:
                dem_rx.fill(0)
            else:
                cv2.resize(scale_tail[component], (w, h), dst=dem_rx, interpolation=cv2.INTER_CUBIC)
            dem_rx[by0:by1, bx0:bx1] += field
            dest[sy0:sy1, sx0:sx1] += dem_rx[sy0:sy1, sx0:sx1] * support
        for row in details:
            if row is not None and row["name"] == "face_scale":
                row["support"] = "local_v5"

    # ── EYEBALL SIZE: HỢP LÊN ÁNH XẠ ĐÃ RÀO CỦA PHẦN CÒN LẠI, KHÔNG CỘNG ──────────────────────
    # Eyeball Size góp Δ(y) = E(G_r(y)): phép phóng mống mắt đặt trên ảnh NGUỒN, rồi phần còn lại
    # dời cả con mắt — xem `_eyeball_on_rest` cho lý do và số đo (bờ mi dịch tới 0,012 IPD khi
    # CỘNG). `G_r` là ánh xạ của MỌI nhóm khác SAU hàng rào tô-pô, không phải trước:
    #
    #   · Hàng rào có đường TÍCH PHÂN FLOW (`topology_guard`): nó thu CẢ trường về lưới chuẩn
    #     900 px, coi là vận tốc, tích phân rồi phóng tuyến tính lên lại. Đường đó KHÔNG giữ phép
    #     hợp (exp(v_r + Δ) ≠ exp(v_r) ∘ M_E) và xoá luôn mép sắc 0,030 IPD của dải mi ở lưới
    #     900. Đo 19/09, 4 ảnh studio @1024: Tư thế đầu yaw −100 / pitch +100 tự mình đã đi
    #     đường flow; hợp Δ TRƯỚC hàng rào thì bờ mi vẫn dịch 0,37–1,33 px, hợp SAU thì về mức
    #     đối chứng (một mình thanh này).
    #   · Không cần rào lại sau khi hợp: det J_M(y) = det J_E(G_r(y)) · det J_Gr(y), tích hai số
    #     dương — `G_r` đã qua rào, `E` khả nghịch theo dựng (det ≥ 0,54 đo ở −100). Cùng lẽ với
    #     Liquify hợp SAU hàng rào (xem khối LIQUIFY). Vẫn đếm lại tô-pô ở khổ thật TRONG cửa sổ
    #     Eyeball cho chắc; hỏng (chưa từng đo được) thì không bàn giao, để `finalize_displacement`
    #     rào cả ánh xạ như đường thường.
    #   · Nên với MỌI pixel ngoài cửa sổ Eyeball, ảnh ra TRÙNG BIT với preset không có thanh này.
    #
    # Hàng rào của phần còn lại chạy Ở ĐÂY thay vì trong `finalize_displacement`, và kết quả
    # (cặp mảng + siêu dữ liệu) bàn giao qua `_rao_san_dat` — `finalize_displacement` nhận đúng
    # cặp mảng ấy thì dùng lại, không rào lần hai. Mọi người gọi (app, test, bench) vẫn gọi đúng
    # cặp hàm cũ theo đúng thứ tự cũ.
    #
    # Một mình thanh này (`rest_any` False): phần còn lại là đồng nhất, đường cũ `_eyeball_one`
    # lấy mẫu thẳng trên lưới pixel và đi qua hàng rào ở `finalize_displacement` như trước —
    # cùng những con số, từng bit (det ≥ 0,54 nên rào trả nguyên trường).
    #
    # KHÔNG ĐI QUA LỚP BẢO VỆ NÀO — `anatomy.SPEC` khai `protection_masks=()` cho nó, và đây là
    # chỗ lời khai ấy thành sự thật. Trường này là một phép ĐỒNG DẠNG trên phần mống mắt nhìn
    # thấy; nhân nó với một mặt nạ biến thiên theo vị trí (`conf`, mày, …) là thôi đồng dạng —
    # mống mắt méo đúng chỗ cần tròn. Còn lớp HARD mống mắt thì chính là thứ đã dìm thanh này
    # về 0,13 %IPD (đo 19/09). Thứ giữ bờ mi và mọi thứ ngoài khe mắt đứng yên là CHÍNH HÌNH
    # HỌC của trường: `E` bằng đúng 0 trên và ngoài vòng mi nguồn.
    # KHÔNG QUA CHỐT RIGID MỐNG MẮT — chốt đó tước đúng phần PHÓNG (đo 19/09 trên trường lưới
    # cũ: 0,87…1,04 → 0,31…0,43 %IPD). KHÔNG QUA ĐUÔI KHUẾCH TÁN — trường sống gọn trong khe mi,
    # không có gì để «nối dài ra ngoài đầu»; kéo MỘT MÌNH thanh này không trả tiền dựng đuôi.
    # VẬT CẦM VẪN ĐƯỢC NÉ: `_occlusion_keep` đo trên đúng Δ sắp giao, như mọi nhóm. Ramp của nó
    # không còn góp vào `occ_tail` (đuôi đã dựng xong ở trên) — cũng không cần: `E` bằng 0 ngoài
    # khe mi nên ở mép vật nó chỉ chạm sàn `OCCL_FEATHER_MIN`, tức ramp LỎNG NHẤT, và `min`
    # của `occ_tail` vốn không bao giờ chọn nó.
    if eyeball_later:
        meta_rao = None
        rest = None
        if rest_any:
            mx, my, meta_rao = topology_guard(
                mx, my, float(face.ipd),
                canonical_flow=headpose_canonical and any(float(getattr(p, key)) != 0. for key in HEADPOSE_KEYS))
            rest = (mx, my, box)
        # Hàng rào CHẶN phần còn lại (trả đồng nhất + `blocked`): chặn luôn Eyeball, đúng như khi
        # còn rào CẢ khối — «hiệu ứng bị CHẶN… Trả ảnh KHÔNG bóp» phải là sự thật, không để một
        # thanh lọt qua trong khi `clamp_reason` nói không thanh nào. Vẫn bàn giao để
        # `finalize_displacement` không rào lại ánh xạ đồng nhất rồi khai «identity_guarded».
        blocked = bool(meta_rao is not None and meta_rao.get("blocked"))
        # Dựng ĐỦ mọi mắt trên cùng một ánh xạ rồi mới cộng: mắt phải không được đọc ánh xạ đã
        # mang phần Δ của mắt trái.
        built = [(name, gp, slot,
                  None if blocked else _eyeball_field((h, w), face, gp, rest=rest))
                 for name, gp, slot in eyeball_later]
        touched = []
        for name, gp, slot, eb in built:
            if eb is None:
                details[slot] = {"name": name, "controls": 0, "requested_amplitude": 0.0,
                                 "solver": EYEBALL_SOLVER}
                if blocked:
                    details[slot]["blocked"] = True
                continue
            dx = np.zeros((by1 - by0, bx1 - bx0), np.float32)
            dy = np.zeros_like(dx)
            spans = []
            for (wy0, wy1, wx0, wx1), wdx, wdy in eb["windows"]:
                cy0, cy1 = max(wy0, by0), min(wy1, by1)
                cx0, cx1 = max(wx0, bx0), min(wx1, bx1)
                if cy1 <= cy0 or cx1 <= cx0:
                    continue
                src = (slice(cy0 - wy0, cy1 - wy0), slice(cx0 - wx0, cx1 - wx0))
                dst = (slice(cy0 - by0, cy1 - by0), slice(cx0 - bx0, cx1 - bx0))
                dx[dst] = wdx[src] * fade[dst]
                dy[dst] = wdy[src] * fade[dst]
                spans.append((dst, (slice(cy0, cy1), slice(cx0, cx1))))
                touched.append((cy0, cy1, cx0, cx1))
            amp = float(np.hypot(dx, dy).max()) / max(float(face.ipd), 1e-6)
            occ_full, occ_note = _occlusion_keep((h, w), face, t, mc, dx, dy, name, box=box)
            if occ_full is not None:
                occ = occ_full[by0:by1, bx0:bx1]
                dx = dx * occ
                dy = dy * occ
            # Chỉ cộng trong cửa sổ: ngoài đó Δ bằng đúng 0.0 (kể cả sau khi nhân `occ`), và
            # `x + 0.0 == x` — không cần quét cả hộp.
            for dst, frame in spans:
                mx[frame] += dx[dst]
                my[frame] += dy[dst]
            row = {"name": name, "controls": 0, "requested_amplitude": round(amp, 5),
                   "solver": EYEBALL_SOLVER}
            row.update(eb["note"])
            if occ_note is not None:
                row["occlusion"] = occ_note
            details[slot] = row
        if meta_rao is not None:
            sach = True
            for cy0, cy1, cx0, cx1 in touched:
                # Chờm 2 px: sai phân trung tâm của det và ô lưới ở mép cửa sổ đọc hàng/cột ngay
                # ngoài nó.
                sl = (slice(max(0, cy0 - 2), min(h, cy1 + 2)), slice(max(0, cx0 - 2), min(w, cx1 + 2)))
                if protect.dem_topo(mx[sl], my[sl]) != (0, 0):
                    sach = False
                    break
            if sach:
                meta_rao = dict(meta_rao)
                meta_rao["eyeball_after_guard"] = True
                _rao_san_dat(mx, my, meta_rao)
    return mx, my, details


#: ── VÒNG KÍN CHỌN BỀ RỘNG DẢI QUANH VẬT CẦM ─────────────────────────────────────────────────
#: Khởi từ L = 3·|d|_mép-vật rồi nới ×1.35 tới khi det_min@900 của trường ĐÃ nhân ≥ GUARD_MARGIN.
#:
#: VÌ SAO PHẢI VÒNG KÍN — mọi luật tĩnh đã đo đều sinh fold trên demo_train_7 (mức trần):
#:     feather 0.15 IPD → 285 fold · 0.22 IPD → 16 · k=2.2·|d|mép → 165 · k=3.0 → 13
#: trong khi P0 (không mask) = 0 fold trên cả 3 ảnh thử — 100% fold do chính mask sinh ra.
#: Vòng kín ăn đúng tiêu chí engine đang dùng (GUARD_MARGIN): 6/6 cấu hình {3 ảnh × trần,
#: nửa trần} cho 0 fold / 0 quad / 0.000 px trong lõi vật
#: (`engine/bench/OCCLUSION-AWARE-RESHAPE.md` §1.2).
#:
#: |d| đo TẠI MÉP VẬT (vành 3 px quanh mask), không phải max toàn ảnh: đo được max toàn ảnh
#: lớn gấp 1.62–4.17× mép vật, và dải rộng thừa chính là thứ ăn biên độ khuôn mặt quanh vật.
OCCL_FEATHER_START = 3.0
OCCL_FEATHER_GROW = 1.35
OCCL_FEATHER_ITERS = 4
#: Sàn bề rộng dải (IPD) khi trường tại mép vật ≈ 0 — vẫn phải có vành mềm quanh keep=0 để
#: mọi nhóm slider tương lai không dựng mép đứng; cùng bậc với HARD_FEATHER của protect.
OCCL_FEATHER_MIN = 0.06

#: Ngưỡng cảnh báo cho hệ số co. Dưới mức này người dùng NHÌN THẤY slider yếu đi rõ rệt —
#: đo được: λ = 0.70 làm dịch chuyển tại landmark tụt từ 0.089 xuống 0.068 IPD, mất 24%.
CLAMP_WARN = 0.80

#: Ngưỡng "NÓI TO" trong `clamp_reason`. Từ 31/07 nó KHÔNG chặn nữa: đo được bốn thanh mày kéo
#: hết cỡ bị trả identity im lặng trên 6/54 ảnh @900px (maxΔ = 0.0/255) trong khi một thanh đơn
#: lẻ cho 132/255 — kéo mà màn hình đứng im là kiểu hỏng tệ nhất vì không có tín hiệu nào. Giao
#: một hiệu ứng yếu VÀ nói rõ nó yếu đi bao nhiêu (qua `clamp_reason`) thắng cả hai phương án cũ.
CLAMP_FLOOR = 0.50

#: σ làm mượt trường VẬN TỐC ở nhánh thoái lui, theo IPD trên lưới chuẩn.
#:
#: VÌ SAO TỒN TẠI: mặt nạ bảo vệ là TÍCH của nhiều lớp (envelope, fade nền, phân vùng…); hai ba
#: lớp cùng dốc chồng lên nhau tạo vách gradient ≈ 1.3 > 1 ngay trên vùng mày — nếp gấp nướng
#: sẵn vào trường mà `FEATHER_MAX` không cứu được (nhóm mày biên độ 0.199 IPD cần feather
#: 2.2·0.199 = 0.44 nhưng trần là 0.26). Tích phân flow không sửa nổi vách trong chính VẬN TỐC:
#: đo steps 6→10 trên 6 ảnh hỏng, fold/quad đứng nguyên (vd train_50: n=3,q=19 ở cả ba mức).
#: Blur σ nhỏ lên vận tốc rồi HIỆU CHỈNH LẠI biên độ về đúng yêu cầu thì khử sạch: đo 7 ảnh ×
#: {900, 1400}px, σ=0.010 đã cho 0 fold / 0 quad ở MỌI ca, giữ 100% biên độ. Lấy 0.015 để có
#: dự phòng; ở IPD 137 @900px nó là 2.1px — dưới ngưỡng thấy được của một phép warp chân dung.
#: Chỉ chạy khi flow nguyên bản đã trượt, nên đường chính không đổi một pixel nào.
FLOW_SMOOTH_SIGMA = 0.015

#: Thang hạ biên độ VẬN TỐC ở nhánh thoái lui mềm, sau khi đã làm mượt. η=1.00 đứng đầu vì đo
#: được nó qua ở 9/9 ca thử — các mức dưới chỉ là lưới an toàn cho trường bệnh lý chưa gặp.
FLOW_DESCENT = (1.00, 0.95, 0.90, 0.85, 0.80, 0.75, 0.70, 0.65, 0.60, 0.55, 0.50)

#: Khổ chuẩn để ĐO hàng rào. Số pixel Jacobian âm phụ thuộc độ phân giải, nên phải đo ở một khổ
#: cố định rồi áp hệ số ở mọi khổ — nếu không preview và export co khác nhau. Xem `topology_guard`.
GUARD_PX = 900

#: Biên an toàn cho định thức Jacobian ở khổ chuẩn.
#:
#: VÌ SAO CẦN: hàng rào ĐO ở `GUARD_PX` = 900 nhưng ảnh xuất ra tới 45 MP. Đo ở khổ chuẩn là bắt
#: buộc — nếu đo ở khổ đang render thì preview và export nhận hai hệ số co khác nhau, và gate
#: «bóp mặt bất biến độ phân giải» (nay `tests/test_reshape_all.py`) TRƯỢT ngay lần chạy đầu.
#: Nhưng một ô lưới có định thức dương SÁT 0 ở 900px có thể âm ở khổ lớn hơn, vì lấy mẫu dày
#: hơn thì thấy chi tiết mà khổ nhỏ đã làm trơn mất. Biên là khoảng dự phòng mua sẵn cho chênh
#: lệch đó.
#:
#: QUÉT ĐO ĐƯỢC trên 16 ca × 2 ảnh (final / quad còn lại, và hệ số co thấp nhất):
#:      0.02 -> final 7 (4 ca) · quad 35 (6 ca) · clamp 0.76
#:      0.06 -> final 3 (2 ca) · quad 29 (5 ca) · clamp 0.74
#:      0.12 -> final 0        · quad  3 (2 ca) · clamp 0.70
#:      0.20 -> final 0        · quad  0        · clamp 0.63   <- chọn
#:
#: GIÁ PHẢI TRẢ, nói thẳng: biên rộng hơn thì co mạnh hơn ở ca cực đoan. Trung vị hệ số co vẫn là
#: 1.00 — phần lớn ca KHÔNG bị co chút nào — nhưng ca kéo bốn thanh cùng hết cỡ tụt xuống 0.63.
#: Mức đó người dùng thấy được, nên nó được BÁO RA trong `clamp_reason`, không giấu.
GUARD_MARGIN = 0.20

#: Các mức co được phép. Thang bậc thô để λ bất biến theo độ phân giải — xem `topology_guard`.
#: Nối dài dưới `CLAMP_FLOOR` từ 31/07: dưới sàn thì BÁO TO trong `clamp_reason` chứ không chặn
#: — identity im lặng là kết cục tệ hơn mọi mức λ dương. Không còn 0.0: mức đó là `_blocked`.
LAMBDA_LADDER = (1.00, 0.95, 0.90, 0.85, 0.80, 0.75, 0.70, 0.65, 0.60, 0.55, 0.50,
                 0.45, 0.40, 0.35, 0.30, 0.25, 0.20, 0.15, 0.10, 0.05)


def _blocked(ix, iy, h, w, meta, why):
    """Trả ánh xạ ĐỒNG NHẤT. Không bao giờ giao một map còn gấp chỉ để giữ hiệu ứng."""
    meta.update(reshape_clamp_factor=0.0, reshape_effective_amplitude=0.0,
                fold_after=0, quad_after=0, blocked=True,
                topology_method="blocked_identity",
                clamp_reason=f"hiệu ứng bị CHẶN: {why}. Trả ảnh KHÔNG bóp.")
    return (np.broadcast_to(ix, (h, w)).astype(np.float32).copy(),
            np.broadcast_to(iy, (h, w)).astype(np.float32).copy(), meta)


def _integrate_velocity(vx: np.ndarray, vy: np.ndarray, scale: float = 1.0,
                        steps: int = 6) -> tuple[np.ndarray, np.ndarray]:
    """
    Mũ của một trường vận tốc tĩnh bằng scaling-and-squaring.

    Đầu vào/đầu ra đều là PHẦN DỊCH CHUYỂN trên lưới chuẩn. Bắt đầu bằng một bước rất nhỏ
    ``v / 2**steps``, rồi tự hợp thành ``φ ← φ ∘ φ`` đúng `steps` lần:

        u_new(x) = u(x) + u(x + u(x))

    Mỗi bước nhỏ giữ hướng; hợp các ánh xạ giữ hướng vẫn giữ hướng. Đây là cách chuẩn để dựng
    biến dạng diffeomorphic trong đăng ký ảnh y khoa, và khác hoàn toàn với blur map sau khi nó
    đã gấp: không che nếp gấp, mà thay cách đi từ identity tới target bằng một flow khả nghịch.
    """
    h, w = vx.shape[:2]
    div = float(1 << int(steps))
    u = np.asarray(vx, np.float32) * np.float32(scale / div)
    v = np.asarray(vy, np.float32) * np.float32(scale / div)
    x = np.broadcast_to(np.arange(w, dtype=np.float32)[None, :], (h, w))
    y = np.broadcast_to(np.arange(h, dtype=np.float32)[:, None], (h, w))
    for _ in range(int(steps)):
        # `x + u` đã là float32 mới, liền mạch (broadcast float32 + float32) — `.astype`
        # ở đây chỉ là một bản sao thừa, đã bỏ 27/08 (giá trị trùng bit).
        map_x = x + u
        map_y = y + v
        u = u + cv2.remap(u, map_x, map_y, interpolation=cv2.INTER_LINEAR,
                          borderMode=cv2.BORDER_REPLICATE)
        v = v + cv2.remap(v, map_x, map_y, interpolation=cv2.INTER_LINEAR,
                          borderMode=cv2.BORDER_REPLICATE)
    return u, v


def topology_guard(mx: np.ndarray, my: np.ndarray, ipd: float,
                   max_iter: int = 7, *, canonical_flow: bool = False
                   ) -> tuple[np.ndarray, np.ndarray, dict]:
    """
    Đưa trường dịch chuyển về một ánh xạ KHẢ NGHỊCH. Trả (mx, my, siêu dữ liệu).

    Đường chính coi displacement MLS là stationary velocity field rồi tích phân
    scaling-and-squaring. Cách này thay đường đi identity→target chứ không blur nếp gấp hay
    giảm slider. Thang co ``F_λ = I + λ·(F − I)`` chỉ còn là đường lui an toàn nếu phép flow
    hiếm khi không vượt được kiểm tra ở khổ thật.

    VÌ SAO ĐƯỜNG LUI KHÔNG CO ĐIỂM ĐÍCH (đã đo):
    Co tại điểm đích rồi chạy lại MLS làm bài toán ĐỔI NGHIỆM, nên số pixel gấp KHÔNG đơn điệu
    theo λ. Đo trên `jaw_l+v_shape_l` (09072026): λ=0.90 cho 27 pixel gấp, λ=0.85 cho 36, λ=0.80
    cho 37 — tăng lên khi co mạnh hơn. Tìm kiếm nhị phân trên một hàm không đơn điệu sẽ hội tụ về
    một λ sai. Co trường cuối thì đơn điệu ở 12/12 ca đo được, nên nhị phân hợp lệ.

    CHỖ NÀY LÀ HÀNG RÀO, KHÔNG PHẢI CHỖ CHỈNH THẨM MỸ. Nó chỉ chạy khi trường ĐÃ hỏng về tô-pô,
    hoặc mất biên Jacobian, và mọi lần nó chạy đều được ghi vào siêu dữ liệu trả về UI — xem
    `topology_method` và `clamp_reason`.
    """
    h, w = mx.shape[:2]
    ix = np.arange(w, dtype=np.float32)[None, :]
    iy = np.arange(h, dtype=np.float32)[:, None]
    dx, dy = mx - ix, my - iy
    amp0 = float(np.hypot(dx, dy).max()) / max(float(ipd), 1e-6)

    # ĐO Ở KHỔ CHUẨN, ÁP Ở MỌI KHỔ.
    #
    # Số pixel Jacobian âm phụ thuộc độ phân giải: cùng một trường, ở 900px đếm khác ở 1400px và
    # khác hẳn ở 45 MP. Nếu λ tính từ con số đó thì preview và export nhận hai hệ số co KHÁC
    # NHAU, tức người dùng duyệt một ảnh rồi nhận một ảnh khác. Gate «bóp mặt bất biến độ phân
    # giải» (nay `tests/test_reshape_all.py`) bắt được đúng lỗi này ngay lần chạy đầu.
    #
    # Cùng nguyên tắc với `pipeline.FACE_DETECT_PX` và `geometry._ANCHOR_PX`: đo một lần ở khổ
    # chuẩn, dùng lại ở mọi nơi. Trường dịch chuyển vốn trơn nên thu nhỏ để ĐO là hợp lệ; chỉ
    # KẾT QUẢ ĐO (một con số λ) được mang sang, không phải trường đã thu nhỏ.
    # LUÔN lấy mẫu về đúng một lưới, kể cả khi phải PHÓNG TO. Bản trước chỉ thu nhỏ khi ảnh lớn
    # hơn khổ chuẩn, nên render ở 900px đo trên lưới GỐC còn render ở 1400px đo trên lưới đã thu
    # bằng INTER_AREA (lấy trung bình) — hai lưới khác nhau, hai λ khác nhau, và gate ấy trượt
    # đúng mục "bóp mặt bất biến độ phân giải".
    #
    # INTER_LINEAR chứ không INTER_AREA: cần LẤY MẪU cùng một trường liên tục ở cùng những vị
    # trí, không cần lọc chống răng cưa. INTER_AREA lấy trung bình theo tỉ lệ thu, nên kết quả
    # phụ thuộc khổ nguồn — đúng thứ đang cần loại bỏ.
    k = GUARD_PX / max(h, w)
    sw = max(int(round(w * k)), 16)
    sh = max(int(round(h * k)), 16)
    px = cv2.resize(dx, (sw, sh), interpolation=cv2.INTER_LINEAR) * k
    py = cv2.resize(dy, (sw, sh), interpolation=cv2.INTER_LINEAR) * k
    sx = np.arange(sw, dtype=np.float32)[None, :]
    sy = np.arange(sh, dtype=np.float32)[:, None]

    def bad(lam, margin=0.0):
        # float32 + float32 → float32 sẵn; `.astype` cũ chỉ sao chép thừa (bỏ 27/08, trùng bit).
        # `dem_topo` gộp jacobian + quad một lượt quét (PERF 27/08, trùng bit — xem protect.py);
        # ở lưới chuẩn 900 nó không lãi mấy nhưng giữ MỘT đường mã với các phép kiểm khổ thật.
        a = sx + px * lam
        b = sy + py * lam
        return protect.dem_topo(a, b, det_margin=margin)

    # Same map, two thresholds: share derivatives/quad geometry, preserve both counts exactly.
    (f0, mn), q0 = protect.dem_topo_nguong(sx + px, sy + py, (0.0, GUARD_MARGIN))
    meta = {
        "reshape_requested_amplitude": round(amp0, 5),
        "reshape_clamp_factor": 1.0,
        "reshape_effective_amplitude": round(amp0, 5),
        "fold_before": f0, "fold_after": f0,
        "quad_before": q0, "quad_after": q0,
        "topology_method": "identity",
        "blocked": False,
        "clamp_reason": "",
    }

    # ── ĐƯỜNG CHÍNH: TÍCH PHÂN FLOW, KHÔNG HẠ BIÊN ĐỘ ─────────────────────────────────────
    #
    # `anatomy.build` có thể cho một cấu hình control point hoàn toàn hợp lệ (Delaunay đích:
    # 0 tam giác đảo) nhưng MLS rigid vẫn vọt lố GIỮA các điểm và tạo fold. Co toàn trường chữa
    # dấu Jacobian bằng cách làm slider yếu đi; bốn ca V-Shape=-100 trước đây thậm chí bị trả
    # ảnh gốc. Flow ở đây giữ nguyên control/field làm VẬN TỐC và tích phân nó thành một ánh xạ
    # khả nghịch. Đo trên 64 tổ hợp xuyên mọi tab: 0 final fold, 0 quad, không blocked, giữ tối
    # thiểu khoảng 98% biên độ — thay vì có ca clamp 0.00 trả nguyên ảnh.
    #
    # Chạy khi lưới chuẩn không còn biên an toàn. Quyết định trên chính lưới cố định nên preview
    # và export đi cùng một nhánh; không dùng số pixel xấu ở khổ đang render để chọn thuật toán.
    mq = q0
    # Head-pose triangle seams can self-cut only at export resolution. Its production
    # recipe-v6 policy is always the same canonical velocity integrator, rather than
    # choosing identity at preview and flow at export from native raster counts.
    # Saved recipes v1–v5 retain the original route. Final native checks and all
    # failure fallbacks remain mandatory.
    need_flow = bool(mn or mq or canonical_flow)
    if canonical_flow:
        meta["topology_policy"] = "headpose_canonical_flow"
    if not need_flow:
        # ── CỬA VÀO FLOW THỨ HAI: LƯỚI CHUẨN SẠCH NHƯNG KHỔ THẬT TỰ CẮT (sửa 27/08/2026) ──
        #
        # VÌ SAO: mesh head-pose (`headpose.render_inverse`) CÓ vùng che khuất tự cắt dưới
        # thang lưới chuẩn — số «ô tự cắt» đếm ở khổ thật PHỤ THUỘC ĐỘ PHÂN GIẢI. Đo 27/08
        # trên ảnh 60,2 MP của Đại ca (head_pitch −100, cùng MỘT trường 5,72 %IPD): 12 ô
        # @1600 nhưng 143 ô @4224×6336. Bản trước rơi các trường này xuống thang λ bên dưới
        # rồi `continue` hạ λ theo phép đếm đó, nên preview chốt λ=0.60 còn export chốt
        # λ=0.15 — người dùng duyệt một ảnh, nhận một ảnh khác (phá bất biến A-2, đúng lỗi
        # mà chú thích «ĐO Ở KHỔ CHUẨN, ÁP Ở MỌI KHỔ» phía trên tuyên bố chống).
        #
        # LỐI RA ĐÚNG là flow, không phải hạ λ: vận tốc tích phân trên LƯỚI CHUẨN cố định
        # nên mọi khổ nhận cùng một trường liên tục, và endpoint khả nghịch khử đúng vùng
        # tự cắt. Đo 27/08 trên chính trường trên: flow cho 0 fold / 0 quad ở CẢ 1600 lẫn
        # 6336, giữ 99,9% biên độ — thay vì 60%/15% như thang λ.
        # `ix + dx` đã cho mảng float32 mới — `.astype` cũ là bản sao 240 MB thừa ở 60 MP
        # (bỏ 27/08, giá trị trùng bit; mọi chỗ cùng dạng trong hàm này sửa cùng lý do).
        # `dem_topo` đo jacobian + quad MỘT lượt quét dải trên cùng (a, b) — trùng bit với
        # cặp `jacobian_det`+`quad_flips` rời, đỡ ~15 mảng tạm 240 MB/lượt kiểm ở 60 MP
        # (PERF 27/08 mũi EF; trùng bit canh ở `engine/tests/test_protect_dem_topo.py`).
        a = ix + dx
        b = iy + dy
        n, q = protect.dem_topo(a, b)
        if n == 0 and q == 0:
            # Nguyên trường sạch cả lưới chuẩn (kèm biên) lẫn khổ thật — giao nguyên map,
            # đúng đường `chosen == 1.0` cũ, bit-một-bit (dx·1.0 là chính dx).
            meta.update(fold_after=0, quad_after=0, blocked=False,
                        topology_method="identity_guarded", clamp_reason="")
            return a, b, meta
        need_flow = True
        meta["topology_fullres_selfcut"] = (
            f"lưới chuẩn sạch (biên {GUARD_MARGIN}) nhưng khổ {w}×{h} còn {n} pixel gấp, "
            f"{q} ô tự cắt — chuyển sang tích phân flow, KHÔNG hạ λ theo phép đếm phụ "
            f"thuộc độ phân giải")
    if need_flow:
        amp_std = float(np.hypot(px, py).max())
        velocity_scale = 1.0
        # Flow đi theo đường cong nên |exp(v)| không bằng đúng |v|. Hiệu chỉnh lặp ở LƯỚI CHUẨN
        # để biên độ endpoint khớp yêu cầu, thay vì chấp nhận slider yếu đi. Ba vòng đủ đưa ca
        # tổ hợp cực hạn từ 93–94% lên sát 100%; không phụ thuộc khổ render.
        #
        # `khop`: khi vòng hiệu chỉnh THOÁT SỚM thì `velocity_scale` chưa đổi từ sau lượt tích
        # phân cuối — tích phân lại y nguyên đầu vào chỉ cho lại đúng mảng cũ (thuật toán tất
        # định), nên bỏ lượt gọi thừa đó (PERF 27/08, trùng bit).
        khop = False
        for _ in range(3):
            fu, fv = _integrate_velocity(px, py, velocity_scale)
            flow_amp = float(np.hypot(fu, fv).max())
            corr = amp_std / max(flow_amp, 1e-9)
            if abs(corr - 1.0) < 1e-3:
                khop = True
                break
            velocity_scale = float(np.clip(velocity_scale * corr, 0.50, 2.00))
        if not khop:
            fu, fv = _integrate_velocity(px, py, velocity_scale)

        # LINEAR có chủ ý: cubic có thể vọt lố giữa hai mẫu dù lưới flow đã khả nghịch, tức tự
        # đưa nếp gấp trở lại ở đúng phép phóng cuối. Trường ở cạnh dài 900 đã dư mật độ cho ảnh.
        fx = cv2.resize(fu, (w, h), interpolation=cv2.INTER_LINEAR) / max(k, 1e-9)
        fy = cv2.resize(fv, (w, h), interpolation=cv2.INTER_LINEAR) / max(k, 1e-9)
        a = ix + fx
        b = iy + fy
        n, q = protect.dem_topo(a, b)   # gộp một lượt, trùng bit (PERF 27/08)
        if n == 0 and q == 0:
            eff = float(np.hypot(fx, fy).max()) / max(float(ipd), 1e-6)
            ratio = eff / max(amp0, 1e-9)
            flow_action = (
                f"khử {f0} pixel gấp / {q0} ô tự cắt"
                if f0 or q0
                else "tạo biên an toàn Jacobian"
            )
            meta.update(
                reshape_clamp_factor=round(ratio, 5),
                reshape_effective_amplitude=round(eff, 5),
                fold_after=0, quad_after=0, blocked=False,
                topology_method="stationary_velocity_flow",
                topology_velocity_scale=round(velocity_scale, 5),
                clamp_reason=(f"tích phân flow khả nghịch để {flow_action}; "
                              f"giữ {ratio * 100:.1f}% biên độ"),
            )
            return a, b, meta
        # Hiếm nhưng phải có đường lui: nếu phép phóng lên khổ thật vẫn làm hỏng, tiếp tục
        # thoái lui mềm bên dưới. Không giao map lỗi và cũng không giả vờ flow đã thành công.
        meta["topology_flow_failure"] = f"còn {n} pixel gấp, {q} ô tự cắt"

        # ── THOÁI LUI MỀM 1: LÀM MƯỢT VẬN TỐC, GIỮ NGUYÊN BIÊN ĐỘ ────────────────────────
        #
        # Flow trượt gần như luôn luôn vì VẬN TỐC có vách mặt-nạ (xem `FLOW_SMOOTH_SIGMA`) —
        # phần dư chỉ 1–19 ô trên cả triệu pixel. Chặn trắng vì phần dư đó là đổi một lỗi
        # nhỏ lấy lỗi lớn nhất có thể: slider chết im lặng. Blur MỘT LẦN trên lưới chuẩn nên
        # bất biến theo khổ render; biên độ được hiệu chỉnh lại về đúng yêu cầu nên σ không
        # ăn vào hiệu ứng.
        #
        # ── THOÁI LUI MỀM 2 (cùng vòng lặp, η < 1): HẠ DẦN BIÊN ĐỘ VẬN TỐC ────────────────
        #
        # Với trường bệnh lý mà blur không cứu nổi, hạ η theo thang cố định tới mức khả
        # nghịch đầu tiên. Mỗi mức đều BÁO trong `clamp_reason`; xuống hết thang mới rơi tiếp
        # xuống thang λ endpoint bên dưới.
        sig = FLOW_SMOOTH_SIGMA * float(ipd) * k
        if sig >= 0.3:      # GaussianBlur với σ nhỏ hơn là no-op; mặt quá bé thì bỏ tầng này
            bx = cv2.GaussianBlur(px, (0, 0), sig)
            by = cv2.GaussianBlur(py, (0, 0), sig)
            for eta in FLOW_DESCENT:
                target = amp_std * eta
                vs = 1.0
                # Cùng phép bỏ-gọi-thừa `khop` như nhánh flow chính (PERF 27/08, trùng bit).
                khop = False
                for _ in range(3):
                    fu, fv = _integrate_velocity(bx, by, vs)
                    fa = float(np.hypot(fu, fv).max())
                    corr = target / max(fa, 1e-9)
                    if abs(corr - 1.0) < 1e-3:
                        khop = True
                        break
                    vs = float(np.clip(vs * corr, 0.25, 2.00))
                if not khop:
                    fu, fv = _integrate_velocity(bx, by, vs)
                fx = cv2.resize(fu, (w, h), interpolation=cv2.INTER_LINEAR) / max(k, 1e-9)
                fy = cv2.resize(fv, (w, h), interpolation=cv2.INTER_LINEAR) / max(k, 1e-9)
                a = ix + fx
                b = iy + fy
                n, q = protect.dem_topo(a, b)   # gộp một lượt, trùng bit (PERF 27/08)
                if n or q:
                    continue
                eff = float(np.hypot(fx, fy).max()) / max(float(ipd), 1e-6)
                ratio = eff / max(amp0, 1e-9)
                why = (f"vận tốc được làm mượt σ={FLOW_SMOOTH_SIGMA:.3f} IPD để khử vách "
                       f"mặt nạ ({f0} pixel gấp / {q0} ô tự cắt); giữ {ratio * 100:.1f}% biên độ")
                if eta < 1.0:
                    why += f" — đã hạ thang vận tốc tới η={eta:.2f}"
                if ratio < CLAMP_WARN:
                    why += f" — DƯỚI ngưỡng cảnh báo {CLAMP_WARN}, hiệu ứng yếu đi thấy được"
                meta.update(
                    reshape_clamp_factor=round(ratio, 5),
                    reshape_effective_amplitude=round(eff, 5),
                    fold_after=0, quad_after=0, blocked=False,
                    topology_method="smoothed_velocity_flow",
                    topology_velocity_scale=round(vs, 5),
                    clamp_reason=why,
                )
                return a, b, meta
            meta["topology_smooth_failure"] = (
                f"blur σ={FLOW_SMOOTH_SIGMA:.3f} IPD + thang η tới {FLOW_DESCENT[-1]:.2f} "
                f"vẫn không khả nghịch ở khổ {w}×{h}")


    # QUYẾT λ TRÊN LƯỚI CHUẨN, KHÔNG TRÊN KHỔ ĐANG RENDER.
    #
    # λ phải giống nhau ở mọi khổ, nếu không preview và export co khác nhau. Lưới chuẩn cố định
    # (`GUARD_PX`) cộng thang bậc thô cho điều đó; `GUARD_MARGIN` là khoảng dự phòng để một ô có
    # định thức dương sát 0 ở lưới chuẩn không lật dấu ở khổ lớn hơn.
    #
    # Kiểm ở khổ thật vẫn chạy. Trước 31/07 nó bắt được gấp là CHẶN TRẮNG với lý do "hạ λ theo
    # khổ thật phá bất biến" — nhưng identity ở khổ này và hiệu ứng đầy đủ ở khổ kia là mức phá
    # bất biến LỚN NHẤT có thể (đo được: 4 thanh mày @900px trả 0.0/255 trong khi @1400px trả
    # 132/255). Trượt kiểm khổ thật thì HẠ TIẾP xuống mức λ kế, mỗi lần trượt ghi vào
    # `topology_ladder_slip`.
    #
    # LƯU Ý 27/08/2026: câu «chênh lệch giữa hai khổ bị chặn trên bởi một bậc thang» từng đứng
    # ở đây là SAI — vòng `continue` tụt tự do theo phép đếm khổ thật (đo được λ 0.60 @1600 vs
    # 0.15 @6336 cho cùng một trường head_pitch). Trường «lưới chuẩn sạch nhưng khổ thật tự
    # cắt» nay đã được cửa flow phía trên đón hết, nên thang này chỉ còn chạm tới khi CẢ flow
    # lẫn flow-đã-blur đều thất bại — trường bệnh lý thật sự, nơi «giao map sạch ở khổ đang
    # render» quan trọng hơn «hai khổ cùng một λ». Phần lệch khổ còn sót ở đuôi này là nợ đã
    # biết, có `topology_ladder_slip` làm chứng — ai gặp nó trong meta của một ca THẬT thì đo
    # lại trước khi tin λ.
    chosen = None
    a = b = None
    for lam in LAMBDA_LADDER:
        n_s, q_s = bad(lam, GUARD_MARGIN)
        if n_s or q_s:
            continue
        a = ix + dx * lam
        b = iy + dy * lam
        n, q = protect.dem_topo(a, b)   # gộp một lượt, trùng bit (PERF 27/08)
        if n or q:
            meta["topology_ladder_slip"] = (
                f"λ={lam:.2f} sạch ở lưới chuẩn nhưng còn {n} pixel gấp, {q} ô tự cắt "
                f"ở khổ {w}×{h} — hạ tiếp")
            continue
        chosen = lam
        break

    if chosen is None:
        # Tận cùng của thoái lui: cả 5% biên độ cũng không khả nghịch — trường hỏng thật sự,
        # và identity lúc này là câu trả lời đúng (vẫn báo qua `clamp_reason`, không im lặng).
        return _blocked(ix, iy, h, w, meta,
                        "không mức biến dạng nào khả nghịch, kể cả 5% biên độ")

    if chosen == 1.0:
        # Flow có thể bị loại bởi phép kiểm chặt ở khổ thật trong khi map ban đầu vốn đã sạch
        # và chỉ thiếu GUARD_MARGIN. Khi đó giao nguyên map, không được ghi "co còn 1.00 để
        # khử 0 pixel" như thể đã thay đổi hiệu ứng.
        meta.update(fold_after=0, quad_after=0, blocked=False,
                    topology_method="identity_guarded", clamp_reason="")
        return a, b, meta

    why = f"co còn {chosen:.2f} để khử {f0} pixel gấp"
    if chosen < CLAMP_FLOOR:
        why += (f" — DƯỚI SÀN {CLAMP_FLOOR}: hiệu ứng chỉ còn {chosen * 100:.0f}%, yếu rõ rệt "
                f"nhưng vẫn hơn đứng im không tín hiệu")
    elif chosen < CLAMP_WARN:
        why += f" — DƯỚI ngưỡng cảnh báo {CLAMP_WARN}, hiệu ứng yếu đi thấy được"
    meta.update(reshape_clamp_factor=chosen,
                reshape_effective_amplitude=round(amp0 * chosen, 5),
                fold_after=0, quad_after=0, blocked=False,
                topology_method="global_clamp_fallback", clamp_reason=why)
    return a, b, meta


#: BÀN GIAO «ĐÃ RÀO» giữa hai nửa của cổng cuối: `_grouped_protected_displacement` →
#: `finalize_displacement`. Chỉ có MỘT người đặt: khối Eyeball Size cuối
#: `_grouped_protected_displacement`, khi nó đã tự chạy `topology_guard` trên phần còn lại rồi
#: mới hợp Eyeball lên (xem khối đó). Khoá là DANH TÍNH của cặp mảng (`is`, qua weakref — không
#: giữ mảng sống, không nhầm với một mảng khác trùng địa chỉ sau khi mảng cũ đã chết), nên chỉ
#: đúng cặp mảng vừa trả ra mới được miễn rào; mọi ánh xạ khác đi đường rào như cũ. Tối đa
#: `_RAO_SAN_MAX` mục — người gọi `_grouped_protected_displacement` mà không gọi tiếp
#: `finalize_displacement` chỉ để lại vài weakref chết, không rò mảng nào.
_RAO_SAN: list = []
_RAO_SAN_MAX = 4
_RAO_SAN_LOCK = threading.Lock()


def _rao_san_dat(mx: np.ndarray, my: np.ndarray, meta: dict) -> None:
    with _RAO_SAN_LOCK:
        _RAO_SAN[:] = [e for e in _RAO_SAN if e[0]() is not None][-(_RAO_SAN_MAX - 1):]
        _RAO_SAN.append((weakref.ref(mx), weakref.ref(my), meta))


def _rao_san_lay(mx: np.ndarray, my: np.ndarray) -> dict | None:
    with _RAO_SAN_LOCK:
        for i, (rx, ry, meta) in enumerate(_RAO_SAN):
            if rx() is mx and ry() is my:
                _RAO_SAN.pop(i)
                return dict(meta)
    return None


def finalize_displacement(mx: np.ndarray, my: np.ndarray, face: Face,
                          p: ReshapeParams, *, headpose_canonical: bool = False
                          ) -> tuple[np.ndarray, np.ndarray, dict]:
    """
    Cổng cuối của reshape: hàng rào topology và metadata về transport của iris.

    Iris đã được rigid hoá trên *capsule quét nguồn→đích* trước khi tích phân. Không được chiếu
    lại endpoint sau topology: phép sửa cục bộ đó từng tạo 712–1.184 ô tự cắt trên FFHQ dù map
    flow đầu vào hoàn toàn khả nghịch. Ràng buộc nằm trong velocity field mới giữ được đồng thời
    cả hình tròn của iris lẫn 0 fold/0 quad.
    """
    # Cặp mảng đã được rào NGAY trong `_grouped_protected_displacement` (Eyeball Size chồng lên
    # nhóm khác — xem `_RAO_SAN`): dùng lại đúng lượt rào ấy, không rào lần hai. Rào lần hai
    # không vô hại — ở đường flow nó thu cả trường về lưới 900 px và xoá phép hợp vừa dựng.
    meta = _rao_san_lay(mx, my)
    if meta is None:
        gx, gy, meta = topology_guard(
            mx, my, float(face.ipd),
            canonical_flow=headpose_canonical and any(float(getattr(p, key)) != 0. for key in HEADPOSE_KEYS))
    else:
        gx, gy = mx, my
    active = {
        key for key in anatomy.SPEC
        if float(getattr(p, key, 0.0) or 0.0) != 0.0
    }
    # `IRIS_SCALES` trừ ra: nhóm Eyeball Size không đi qua chốt rigid mống mắt nên khai
    # «đã rigid hoá» cho nó là metadata nói dối.
    if active & (protect.IRIS_MASK_RELEASED - protect.IRIS_SCALES):
        meta["iris_rigid_transport"] = "swept_capsule_velocity"
    return gx, gy, meta


# =================================================================================================
# LIQUIFY — nét cọ tự do, GỘP VÀO CÙNG MỘT PHÉP LẤY MẪU với bóp mặt
# =================================================================================================
#
# WHY NO SECOND `cv2.remap`. The «BÓP MẶT: LUÔN CUỐI, VÀ TRÊN TOÀN KHUNG» block in
# `pipeline._after_portrait` explains why the warp must be the last step: "the warp resamples
# pixels". Two chained remaps put the image through bicubic interpolation TWICE, and each pass loses
# sharpness — "twice as soft" (§A-3 of `docs/BAY-RETOUCH.md`: resample exactly once). The right
# way is to compose the two MAPS and sample the image exactly once.
#
# Hợp ánh xạ thì rẻ: cả hai đều là mảng float32 cỡ ảnh, và hợp chúng chính là `cv2.remap` chạy
# trên MẢNG TOẠ ĐỘ chứ không trên ảnh. Đo ở 1600px: 1.6 ms cho cả hai kênh. So với 332 ms của
# việc chạy lại cả chuỗi thì nó nằm dưới mức nhiễu.
#
# THỨ TỰ: BÓP MẶT TRƯỚC, LIQUIFY SAU. Người dùng kéo thanh trượt trước rồi mới nắn tay những
# chỗ thanh trượt không tới — nên nét cọ phải nằm trên KẾT QUẢ của thanh trượt, đúng như những
# gì họ nhìn thấy lúc kéo. Với ánh xạ nghịch (đích → nguồn) thì "áp A rồi áp B" là C = A ∘ B,
# tức lấy mẫu bảng A tại toạ độ do B chỉ ra — đó chính là hai dòng `cv2.remap` bên dưới.
#
# NO `topology_guard` ON THE LIQUIFY PART. The Liquify field is invertible by construction
# (scaling-and-squaring integration, see `liquify.py`), and composing two invertible maps stays
# invertible. Running the guard again would only reduce the strength of a tool Boss decided must
# be FREE (decision E3 in §M1 of `docs/BAY-RETOUCH.md`).


def liquify_map(shape: tuple[int, int], lq: LiquifyParams | None
                ) -> tuple[np.ndarray, np.ndarray] | None:
    """
    Ánh xạ NGHỊCH (đích → nguồn) của riêng Liquify, cỡ đầy đủ. None nếu không có nét nào.

    `liquify.coarse_velocity` trả vận tốc THUẬN — "nội dung đi về hướng này". `cv2.remap` hỏi
    ngược lại: "pixel đích này lấy màu từ đâu". Nên phải tích phân trường ÂM: dòng chảy của −v
    đúng bằng ánh xạ ngược của dòng chảy của +v, và scaling-and-squaring giữ tính khả nghịch đó
    ở cả hai chiều (xem `_integrate_velocity`).

    TÍCH PHÂN Ở THANG 1/8 RỒI MỚI PHÓNG. `_integrate_velocity` chạy 12 lần `cv2.remap`; ở 1600px
    trên trường cỡ ảnh là 30.7 ms, ở thang 1/8 là 1.5 ms — mà cả hai đều 0 pixel gấp. Đơn vị bên
    trong phép tích phân là Ô LƯỚI chứ không phải pixel: `remap` đọc toạ độ theo chỉ số mảng, nên
    vận tốc phải đổi sang cùng hệ trước khi tích phân và đổi ngược lại sau. Bỏ bước đổi đơn vị là
    sai đúng một hệ số `w/iw` = 8, tức mạnh gấp tám lần.

    PHÓNG PHẦN DỊCH BẰNG `INTER_LINEAR`, KHÔNG PHẢI `INTER_CUBIC` — đây là chỗ đã trả giá và số
    đo rất rõ. Nhân bicubic có thuỳ ÂM nên nó VỌT LỐ ở chỗ trường dốc; với nét `bloat` mạnh, ánh
    xạ thật đã nén diện tích tới det ≈ 0.06, và cú vọt lố đủ để lật dấu:

        nét bloat strength 100, r = 0.05 · lưới thô KHÔNG gấp (det min 0.075)
            phóng CUBIC   → 2 709 pixel Jacobian ≤ 0, det min −0.267   ← pixel rác
            phóng LINEAR  →     0 pixel,             det min  0.075   ← giữ nguyên số của lưới
            phóng LANCZOS →     0 pixel,             det min  0.052

    `reshape.displacement` upsamples with CUBIC and is right to, because the MLS field has passed
    `topology_guard` and never approaches det = 0. Liquify deliberately has NO such guard (Boss
    decision E3, see the block above), so it pays with an interpolation that cannot overshoot.
    Linear interpolation leaves creases at grid-cell borders — which is why integration runs at 1/8
    instead of 1/16: halving the cell size cuts the measured crease from 0.13 px to 0.07 px.
    """
    v = liquify.coarse_velocity(shape, lq)
    if v is None:
        return None
    h, w = int(shape[0]), int(shape[1])
    ih = max(8, round(h / liquify.INTEGRATE_DIV))
    iw = max(8, round(w / liquify.INTEGRATE_DIV))
    sx, sy = iw / float(w), ih / float(h)
    # Vận tốc thì phóng bằng CUBIC được: nó chưa phải ánh xạ, vọt lố ở đây chỉ làm trường mượt
    # hơn một chút rồi bị phép tích phân nuốt — đo được vẫn 0 pixel gấp.
    vx = cv2.resize(v[0], (iw, ih), interpolation=cv2.INTER_CUBIC) * np.float32(sx)
    vy = cv2.resize(v[1], (iw, ih), interpolation=cv2.INTER_CUBIC) * np.float32(sy)

    # SỐ BƯỚC TÍCH PHÂN TỰ TĂNG THEO BIÊN ĐỘ, không cố định 6.
    #
    # Bảo đảm khả nghịch của scaling-and-squaring nằm ở chỗ bước NHỎ NHẤT phải ngắn so với lưới.
    # Với các thanh trượt bóp mặt (`anatomy.SPEC`: 71 thanh, mỗi thanh một trần `max_disp`; đếm
    # 24/09) thì biên độ có trần giải phẫu nên 6 bước luôn đủ; Liquify thì
    # KHÔNG có trần nào (§E3 — tự do hoàn toàn), và thanh `Flow` mới cho phép giữ chuột yên một
    # chỗ để cộng dồn không giới hạn. Nét 60 nhịp `bloat` 100 đo được 47 580 pixel gấp ở 6 bước
    # cố định — xem `liquify.INTEGRATE_MAX_STEP` để có cả bảng quét. Vòng lặp này chỉ chạy khi
    # biên độ thật sự lớn, nên mọi nét thường vẫn đi đúng 6 bước và ra ĐÚNG kết quả cũ, từng bit.
    steps = int(liquify.INTEGRATE_STEPS)
    vmax = float(np.hypot(vx, vy).max())
    while (steps < liquify.INTEGRATE_STEPS_MAX
           and vmax / float(1 << steps) > liquify.INTEGRATE_MAX_STEP):
        steps += 1
    ux, uy = _integrate_velocity(-vx, -vy, steps=steps)
    # PHÓNG PHẦN LỆCH, không phóng toạ độ tuyệt đối — cùng lý do đã ghi trong `displacement`:
    # xa nét cọ thì lệch xấp xỉ 0, nên sai số nội suy của `resize` nhân với 0 vẫn là 0 và vùng
    # không bị kéo giữ nguyên TỪNG BIT ở mọi độ phân giải.
    dx = cv2.resize(ux / np.float32(sx), (w, h), interpolation=cv2.INTER_LINEAR)
    dy = cv2.resize(uy / np.float32(sy), (w, h), interpolation=cv2.INTER_LINEAR)
    mx = (np.arange(w, dtype=np.float32)[None, :] + dx).astype(np.float32)
    my = (np.arange(h, dtype=np.float32)[:, None] + dy).astype(np.float32)
    return mx, my


def _compose(mx: np.ndarray, my: np.ndarray,
             bx: np.ndarray, by: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """
    Hợp hai ánh xạ nghịch: trả C với C(x) = A(B(x)), A = (mx, my), B = (bx, by).

    BORDER_REPLICATE chứ không phải BORDER_CONSTANT: ngoài khung thì bảng A không có giá trị,
    và nhân bản mép cho ra toạ độ hợp lệ sát biên — hằng số 0 sẽ ném mọi pixel tràn ra góc
    trên-trái ảnh thành một vệt.
    """
    return (cv2.remap(mx, bx, by, interpolation=cv2.INTER_LINEAR,
                      borderMode=cv2.BORDER_REPLICATE),
            cv2.remap(my, bx, by, interpolation=cv2.INTER_LINEAR,
                      borderMode=cv2.BORDER_REPLICATE))


def liquify_warp(bgr: np.ndarray, lq: LiquifyParams | None) -> np.ndarray:
    """
    Đường dựng ảnh RIÊNG của Liquify — dùng khi không có khuôn mặt, hoặc khi mọi thanh bóp mặt
    còn ở 0. Trả `bgr` NGUYÊN VẸN (cùng đối tượng) nếu không có nét nào.

    Đây là nửa còn lại của khế ước hiệu năng ghi ở đầu `liquify.py`: nét cọ phải hiện ra trong
    một nhịp kéo chuột, mà `pipeline.apply()` đầy đủ tốn 332 ms. Hàm này chỉ dựng trường và
    remap — 0.9 ms cho phép remap ở 1600px theo bảng đo §0.5.
    """
    if not liquify.touched(lq):
        return bgr
    h, w = bgr.shape[:2]
    m = liquify_map((h, w), lq)
    if m is None:
        return bgr
    return cv2.remap(bgr, m[0], m[1], interpolation=cv2.INTER_CUBIC,
                     borderMode=cv2.BORDER_REPLICATE)


# =================================================================================================
# LỚP 6 «VÁ VIỀN» — nền không còn bị kéo trôi theo má khi bóp mặt
# =================================================================================================
#
# BÀI TOÁN (trinh sát 02/08): warp ngược không hở lỗ nào —
# nhưng khi thu mặt mạnh, dải NỀN/TÓC/CỔ sát viền bị KÉO GIÃN theo vào chỗ mặt vừa rút đi.
# Sọc cổ áo cong đi, ren áo méo — người xem không gọi tên được nhưng thấy «ảnh này bị sửa».
#
# CÁCH CHỮA (prototype ĐẠT ở bench/vien_lop6.py, số: nền động 1.36 → 0.38/255, lõi mặt 0.01–0.02):
#     α_w  = remap(alpha_chủ_thể)      ← alpha đi qua ĐÚNG trường warp của ảnh, nên thu mặt
#                                        thì viền alpha TỰ thu theo — không phải đoán viền mới
#     nền  = khung hiện tại, VÁ dải quanh viền cũ bằng Telea    ← nơi da/tóc cũ có thể lộ ra
#     ra   = warp·α_w + nền·(1−α_w)    ← CHỈ trong vùng trường warp thật sự dịch; ngoài vùng
#                                        giữ nguyên warp cũ, tấm nền vá không lởn vởn ra toàn khung
#
# BA LUẬT BẤT BIẾN của khối này:
#   1. KHÔNG warp → KHÔNG đổi một bit: `warp()` thoát ở `is_identity` từ trước khi tới đây, và
#      đường Liquify-không-bóp-mặt (`liquify_warp`) cũng không đi qua đây — nét Liquify là công
#      cụ TỰ DO (§E3), người dùng có quyền kéo cả nền, nên không được «vá» hộ họ.
#   2. Mọi kích thước khai theo TỈ LỆ IPD (hằng `_VIEN_*_IPD`), không một px cứng nào — preview
#      1600 và export 45MP phải cùng một hành vi. Riêng KẾT CẤU vá Telea thì tính ở LƯỚI CỐ ĐỊNH
#      `_VIEN_LUOI_VA` rồi phóng lên: Telea ở hai khổ là hai kết cấu khác nhau, còn vá một lần ở
#      lưới cố định thì hai khổ chỉ khác nhau đúng phép phóng (đo đối chiếu: bench/vien_lop6.py
#      --doi-chieu-kho).
#   3. Thiếu segment / có lỗi giữa chừng → trả nguyên khung warp cũ, không ném — cùng hợp đồng
#      «bộ dò hỏng không được làm hỏng bóp mặt» của `_occlusion_keep`.

#: Công tắc KỸ THUẬT cho bench đo TRƯỚC/SAU trong cùng một tiến trình (A/B) và cho test chứng
#: minh nhánh dự phòng trùng bit. KHÔNG phải núm người dùng — không vào registry, không vào UI.
VIEN_LOP6_BAT = True    # ← BẬT LẠI 25/08 theo lệnh Đại ca 24/08 «CHẤP NHẬN, BẬT NGAY». Đọc khối dưới.

#: CHỐNG BÓNG MA của chính lớp 6 — xem khối «BÓNG MA» ở `_vien_lop6_ghep`. Cũng là công tắc
#: KỸ THUẬT (A/B + test trùng bit), không phải núm người dùng. TẮT = công thức ghép nguyên bản
#: của 02/08, giữ lại để đo lại cái giá và để phép thử chứng minh được nó sửa đúng chỗ.
VIEN_LOP6_CHONG_MA = True   # ← 26/08, sau khi đo 10/10 ảnh đều có bóng ma. Đọc `_vien_lop6_ghep`.

# ══ SWITCH CONTRACT — read BEFORE touching the line above ══════════════════════════════════
# `VIEN_LOP6_BAT` stays ON by Boss order («CHẤP NHẬN, BẬT NGAY» — accept, turn it on now). The
#   approved preview↔export offset (+0.48…+0.94/255) is pinned as a NAMED threshold in
#   tests/test_vien_lop6_nguong.py, which also pins "flag ON". Turning it off, even for a trial,
#   needs a new dated Boss order and an updated test: a trial switch-off was once forgotten at
#   False for weeks while the docs still said the feature was live.
# Known side effect, now fixed: A/B measurement showed layer 6 ON caused doubled ears (10/10 corpus
#   photos, from Face Size −30 on every SHRINKING slider, resolution-invariant up to 45 MP). The
#   flag is NOT turned off, because that would throw away the approved benefit. The root fix is
#   `VIEN_LOP6_CHONG_MA` (see `_vien_tin_cay` and the «BÓNG MA» block in `_vien_lop6_ghep`): ghosting
#   0.00 in all 36 measured cases, background benefit unchanged (Δ 0.0000). Pinned by
#   tests/test_vien_lop6_bong_ma.py with a negative control.
# A second, independent ghost mechanism exists: the warp_fade_out fence of face_scale.
# The block below explains why the plain blend creates the doubled ear.
# ══ TẠI SAO TỪNG TẮT THỬ CHÍNH KHỐI NÀY (04/08) ═════════════════════════════════════════════
# Công thức ghép là  ra = warp·α_w + nền_TĨNH·(1−α_w)  — «nền tĩnh» là khung GỐC CHƯA WARP.
# Nên ở bất kỳ pixel nào alpha chủ thể không phủ kín (α_w < 1), khối này CHỦ ĐỘNG kéo ảnh gốc
# quay lại đè lên ảnh đã bóp. Vành tai nằm đúng chỗ segment người hay lưỡng lự (tai/tóc/nền chen
# nhau) ⇒ nửa tai đi theo mặt, nửa tai bị tấm gốc dán về chỗ cũ = HAI CÁI TAI CHỒNG NHAU.
# Nó cũng khớp việc «trên tóc đã hết, dưới cổ và mặt vẫn bị»: nới hàng rào chữa được phần tóc ở
# XA, còn dải vá này bám sát ngay viền chủ thể nên nới hàng rào không đụng tới nó.
# Đây là công tắc kỹ thuật A/B có sẵn (không phải núm người dùng) — TẮT là đường tắt rẻ nhất để
# hỏi một câu duy nhất: bóng ma có phải do khối này không.
# ĐÁNH ĐỔI khi tắt: cái mà lớp 6 sinh ra để chữa sẽ quay lại — nền/cổ áo sát viền bị KÉO GIÃN
# theo má khi thu mặt (sọc áo cong, ren méo). Đại ca ngó giúp cả hai thứ khi test.

#: Ngưỡng alpha coi một pixel là «trong chủ thể» khi dò viền — không thứ nguyên, bất biến khổ.
_VIEN_NGUONG_CHU_THE = 0.35
#: Bốn hằng dưới đây là các kích thước px của prototype @1600 (ipd ≈ 187) đổi sang đơn vị IPD,
#: để dải vá trên ảnh export 45MP rộng ĐÚNG bằng ấy phần khuôn mặt chứ không teo lại thành sợi chỉ:
_VIEN_DAI_TRONG_IPD = 0.048   # dải viền phía trong chủ thể (erode 9px của prototype)
_VIEN_DAI_NO_IPD = 0.070      # nở dải sang hai phía (dilate 13px)
_VIEN_TELEA_R_IPD = 0.037     # bán kính Telea (7px)
_VIEN_ZONE_NGUONG_IPD = 0.0016  # trường dịch trên ngưỡng này mới coi là «có warp» (0.3px @1600)
_VIEN_ZONE_SIGMA_IPD = 0.016    # làm mềm mép vùng ảnh hưởng (sigma 3px @1600)
#: Lưới CỐ ĐỊNH để vá Telea — cả preview 1600 lẫn export 45MP đều vá ở đây rồi phóng phần vá
#: lên khổ thật, nên kết cấu vá của hai khổ là MỘT (chỉ khác phép phóng). Ảnh nhỏ hơn lưới thì
#: vá thẳng ở khổ thật.
_VIEN_LUOI_VA = 1024
#: Lưới tấm vá của PHIÊN NHÁP (tầng tương tác B1 + nháp opt-in, 19/09) — `pipeline.Session.reshape_caches` gắn nó
#: lên từng MaskCache của phiên nháp (`mc.luoi_va`). Telea của tấm vá là phí CỐ ĐỊNH theo lưới, không co theo khổ
#: khung: đo @1200 khung kéo Da, bước bóp mặt 48,1 → 24,1 ms (lưới 1024 → 512). Phiên nét/đường xuất KHÔNG gắn
#: ⇒ vẫn `_VIEN_LUOI_VA`, bất biến preview↔xuất giữ nguyên.
VIEN_LUOI_VA_NHAP = 512
#: Vùng ảnh hưởng tính ở lưới thưa 1/4 — nó chỉ là cổng mềm, không cần độ phân giải đầy đủ.
_VIEN_ZONE_BUOC = 4


def _vien_le(v: float, san: int = 3) -> int:
    """Cạnh kernel LẺ gần `v` nhất, không nhỏ hơn `san` — kernel chẵn làm mask lệch nửa pixel."""
    return max(int(san), int(round(v))) | 1


def _vien_alpha(mc: MaskCache, shape: tuple[int, int]) -> np.ndarray | None:
    """
    Alpha chủ thể mềm 0..1 ở khổ `shape` — người + tóc + áo + vật cầm, đúng công thức prototype.

    SkinField suy luận MỘT lần mỗi ảnh (138 ms) và sống theo `mc` (phiên); các khổ kéo giãn
    từ cùng lưới cố định của nó nên preview và export nhìn CÙNG một viền chủ thể. Suy luận
    trên `mc.bgr` (ảnh trước bước màu) chứ không trên khung hiện tại: hình dáng chủ thể không
    đổi theo thanh màu, nên alpha không được tính lại theo từng nấc kéo.
    """
    def _truong():
        try:
            from . import segment
            return segment.segment(mc.bgr)
        except Exception:
            return None

    sf = mc._memo("vien_lop6:field", _truong)
    if sf is None:
        return None
    h, w = int(shape[0]), int(shape[1])

    def _o_kho():
        acc = sf.face + sf.body + sf.hair
        for extra in (sf.clothes, sf.others):
            if extra is not None:
                acc = acc + extra
        a = np.clip(acc.astype(np.float32), 0.0, 1.0)
        a = cv2.resize(a, (w, h), interpolation=cv2.INTER_LINEAR)
        # Làm mềm theo TỈ LỆ khổ (5px @1600) — biên ghép không răng cưa, và không đổi hành vi
        # giữa hai khổ.
        k = _vien_le(max(h, w) / 320)
        return cv2.GaussianBlur(a, (k, k), 0)

    return mc._memo(f"vien_lop6:alpha:{h}x{w}", _o_kho)


def _vien_band(mc: MaskCache, shape: tuple[int, int], ipd: float) -> dict | None:
    """
    Dải vá quanh viền chủ thể CŨ, ở lưới vá cố định — nơi da/tóc cũ có thể lộ ra khi mặt rút đi.

    Trả {"scale", "kich_thuoc_va", "band", "r_telea"} hoặc None (không có viền để vá). Chỉ phụ
    thuộc ẢNH nên sống theo `mc`: kéo slider không dựng lại dải.
    """
    h, w = int(shape[0]), int(shape[1])
    luoi = int(getattr(mc, "luoi_va", _VIEN_LUOI_VA))

    def _dung():
        scale = min(1.0, luoi / max(h, w))
        wh, ww = max(8, round(h * scale)), max(8, round(w * scale))
        a = _vien_alpha(mc, (wh, ww))
        if a is None:
            return None
        ipd_va = float(ipd) * scale
        trong = (a > _VIEN_NGUONG_CHU_THE).astype(np.uint8)
        k_trong = np.ones((_vien_le(_VIEN_DAI_TRONG_IPD * ipd_va),) * 2, np.uint8)
        k_no = np.ones((_vien_le(_VIEN_DAI_NO_IPD * ipd_va),) * 2, np.uint8)
        # Đúng phép dựng của prototype: vành mỏng phía trong viền, rồi nở sang hai phía.
        vanh = ((trong == 1) & (cv2.erode(trong, k_trong) == 0)).astype(np.uint8)
        band = cv2.dilate(vanh, k_no)
        if not band.any():
            return None
        return {"scale": scale, "kich_thuoc_va": (wh, ww), "band": band,
                "r_telea": max(3, int(round(_VIEN_TELEA_R_IPD * ipd_va)))}

    return mc._memo(f"vien_lop6:band:{h}x{w}:{luoi}", _dung)


def _vien_plate(bgr: np.ndarray, mc: MaskCache, bd: dict) -> np.ndarray:
    """
    Tấm nền tĩnh Ở LƯỚI VÁ: khung hiện tại thu về lưới, dải viền cũ được Telea lấp — float32 0..1.

    Vá trên KHUNG HIỆN TẠI (`bgr` = ảnh đã qua các bước màu) chứ không trên ảnh gốc của phiên:
    kéo thanh Nhiệt độ xong mà tấm nền vá vẫn mang màu cũ thì dải viền sẽ đổi màu lệch với phần
    nền còn lại. Vì thế cache theo VÂN TAY nội dung: kéo thanh bóp mặt thì khung vào không đổi
    → Telea chạy đúng MỘT lần cho cả lượt kéo; kéo thanh màu (khi bóp mặt đang bật) thì vân tay
    đổi → vá lại. Giá của chính cái vá lại đó, đo riêng trên `warp` (MIN qua 7 lần):

        1066x1598   TẮT  63.9 ms · BẬT nền-cache  93.2 (+29.3) · BẬT vá-lại  122.7 (+58.9)
        2668x4000   TẮT 333.2 ms · BẬT nền-cache 414.2 (+81.0) · BẬT vá-lại  417.9 (+84.7)

    QUYẾT ĐỊNH (ngưỡng đã giao: thêm >30 ms ở preview thì phải lui về lưới nháp/chỉ-khi-chốt):
    GIỮ NGUYÊN chất lượng đầy đủ ở cả hai đường, vì +29.3 ms là giá của đường NÓNG THẬT (kéo
    thanh bóp mặt — khung vào không đổi nên Telea không chạy lại), nằm dưới ngưỡng. Cột
    «vá lại» +58.9 ms chỉ xảy ra khi kéo thanh MÀU trong lúc bóp mặt đang bật; khung đó vốn
    đã 460–930 ms nên phần thêm là 6–12%, và lui chất lượng ở đó sẽ đổi màu dải viền giữa
    lúc người dùng đang chỉnh màu — sai đúng thứ họ đang nhìn. Nếu về sau cần cắt, chỗ cắt
    rẻ nhất là hạ `_VIEN_LUOI_VA` (lưới CỐ ĐỊNH nên hạ vẫn giữ nguyên bất biến preview↔export).
    """
    h, w = bgr.shape[:2]
    band = bd["band"]
    wh, ww = bd["kich_thuoc_va"]
    # Vân tay: đọc THƯA khung vào (mật độ theo tỉ lệ khổ — cùng số mẫu ở mọi độ phân giải).
    q = max(1, int(round(min(h, w) / 400)))
    dau = hashlib.blake2b(np.ascontiguousarray(bgr[::q, ::q]).tobytes(),
                          digest_size=12).hexdigest()
    nho = mc._cache.get("vien_lop6:plate")
    if nho is not None and nho["dau"] == dau:
        return nho["anh"]
    if bd["scale"] >= 1.0:
        goc = bgr
    else:
        goc = cv2.resize(bgr, (ww, wh), interpolation=cv2.INTER_AREA)
    u8 = np.clip(goc * 255.0, 0.0, 255.0).astype(np.uint8)
    va = cv2.inpaint(u8, band, bd["r_telea"], cv2.INPAINT_TELEA)
    anh = va.astype(np.float32) / 255.0
    mc._cache["vien_lop6:plate"] = {"dau": dau, "anh": anh}
    return anh


def _vien_tin_cay(a_goc: np.ndarray) -> np.ndarray:
    """
    Mức TIN CẬY rằng tấm `nen` ở pixel này là NỀN THẬT chứ không phải chủ thể trá hình.

    Dốc quanh CHÍNH ngưỡng «trong chủ thể» mà file này đã dùng để dò viền
    (`_VIEN_NGUONG_CHU_THE`), nên không đẻ thêm một khái niệm thứ hai về «đâu là người».

    VÌ SAO DỐC CHỨ KHÔNG TUYẾN TÍNH — đo 26/08 trên demo_train_36, `face_size = -100`, cột trái
    là bóng ma còn lại trong vùng chủ thể (p99, thang 255), cột phải là công dụng còn giữ ở vùng
    nền (p99 — phải BẰNG bản cũ mới là không mất gì):
        bản cũ (tin ≡ 1)            50,51  |  15,51
        max(dải vá, 1−a)            40,05  |  14,42   ← quá yếu: 77% bóng ma nằm TRONG dải vá,
                                                         nên lấy max với dải vá là tự mở cổng
        1 − a  (tuyến tính)          4,18  |  13,98   ← còn rò, và đã bắt đầu ăn vào công dụng
        (1 − a)²                     0,62  |  12,62
        dốc quanh ngưỡng  ← CHỌN     0,00  |  15,51   ← sạch hẳn, công dụng TRÙNG KHÍT bản cũ
    Quét rộng 12 ảnh × 3 bộ tham số (`face_size` −100 / −30 / và ca KHÔNG có face_size, chỉ
    cheekbone−40 + jaw−30): bóng ma p99 trung bình 17,14 → 0,00 ở CẢ 36 ca, còn lệch công dụng
    so với bản cũ ở vùng nền là 0,0000 tuyệt đối. Tức đây KHÔNG phải một cuộc đánh đổi.
    """
    hi = _VIEN_NGUONG_CHU_THE
    lo = hi - 0.20
    return np.clip((hi - a_goc) / max(hi - lo, 1e-6), 0.0, 1.0)


def _vien_tron_dai(cu, bgr, va_bb, band_mem, a_w, a, zone):
    """Pure pixel blend, no neighbouring rows. Keep exact float32 operation order for exports."""
    nen = bgr * (1.0 - band_mem)
    vam = va_bb * band_mem              # mảng riêng: `va_bb` có thể là VIEW của tấm plate memo
    nen += vam
    del vam

    # ══ BÓNG MA — vì sao có `tin`, đọc trước khi rút gọn dòng dưới ═══════════════════════
    # Công thức nguyên bản là  ra = warp·α_w + nền·(1−α_w).  «Nền» ngoài dải vá là khung GỐC
    # CHƯA WARP, mà khung gốc VẪN CÒN CHỦ THỂ nằm ở chỗ cũ. Nên ở mọi pixel alpha không phủ
    # kín (α_w < 1) khối này kéo ảnh gốc về đè lên ảnh đã bóp: nửa tai đi theo mặt, nửa tai bị
    # dán về chỗ cũ ⇒ HAI CÁI TAI CHỒNG NHAU. Đo 26/08 trên 10/10 ảnh corpus đều dính, từ mức
    # Face Size −30 (mức dùng thật), mọi thanh THU NHỎ chứ không riêng Face Size, và bất biến
    # khổ (1600 · 3200 · 45MP). Chẩn đoán này đã nằm sẵn trong khối chú thích ngay trên hằng
    # `VIEN_LOP6_BAT` từ 04/08 nhưng chưa ai đo thành số nên chưa ai chốt.
    #
    # `tin` = «tấm `nen` ở pixel này có ĐÁNG TIN là nền thật không», và nó đóng đúng lỗ đó:
    #   · trong dải vá (band_mem→1): `nen` là tấm Telea đã vá — tin tuyệt đối;
    #   · ngoài dải nhưng alpha GỐC thấp (1−a→1): khung gốc ở đó vốn LÀ nền — tin;
    #   · ngoài dải mà alpha GỐC cao: khung gốc ở đó là CHỦ THỂ — cấm tiêm, vì tiêm vào chính
    #     là dán bóng ma. Chỗ ấy giữ nguyên ảnh warp.
    # BẢN VÁ ĐỤNG VÀO ĐÂU — đo theo dải alpha gốc (demo_train_36, face_size −100, p99/255):
    #     a < 0,15  (nền thật, 594 738 px) : |vá − cũ| = 0,00  ← công dụng lớp 6 NGUYÊN VẸN
    #     a 0,15-0,35 (vành chuyển tiếp)   : bóng ma 59,25 → 38,07
    #     a ≥ 0,35  (chủ thể)              : bóng ma 84…121 → 0,00
    # Tức nó KHÔNG lấy bớt của cái lợi để trả cho cái hại: vùng nền không đổi một bit, phần bị
    # chặn đúng bằng phần trước đây đang dán bóng ma. Chỗ duy nhất còn thiệt trên lý thuyết là
    # vùng chủ thể vừa rời đi mà dải vá không với tới khi thu mặt rất mạnh — ở đó nền lại bị
    # kéo giãn theo má như thời chưa có lớp 6; nhưng lối «chữa» cũ cho chỗ ấy là dán ảnh gốc
    # đè lên, tức đổi một artefact nhẹ lấy một cái tai thứ hai. Không đáng.
    # `tin ≡ 1` cho lại ĐÚNG công thức nguyên bản — nhánh dưới giữ để chứng minh điều đó.
    # Inputs remain readonly: pmap probes one row before dispatching that row to a worker.
    # The disabled branch omits only the exact identity multiply by 1.0.
    w_nen = np.subtract(1.0, a_w)
    if VIEN_LOP6_CHONG_MA:
        np.multiply(w_nen, _vien_tin_cay(a), out=w_nen)
    ghep = cu * (1.0 - w_nen)
    np.multiply(nen, w_nen, out=nen)    # `nen` chết sau dòng này — tái dùng làm vế phải
    ghep += nen
    # `cu` là mảng mới của chính `warp` (kết quả remap) — ghi tại chỗ trong hộp là an toàn.
    ra = cu * (1.0 - zone)
    np.multiply(ghep, zone, out=ghep)
    ra += ghep
    return ra


def _vien_lop6_ghep(cu: np.ndarray, bgr: np.ndarray, face: Face,
                    mx: np.ndarray, my: np.ndarray,
                    mx_rs: np.ndarray, my_rs: np.ndarray,
                    mc: MaskCache) -> tuple[np.ndarray, dict]:
    """
    Ghép «vá viền» lên khung ĐÃ warp: trong viền mới lấy ảnh warp, ngoài viền lấy nền tĩnh đã
    vá — nền không còn bị kéo trôi theo má khi bóp. Trả (khung_ra, ghi_chú cho LAST_GUARD).

    `mx/my` là ánh xạ CUỐI (đã hợp Liquify) — alpha chủ thể phải đi qua đúng ánh xạ mà ảnh đi.
    `mx_rs/my_rs` là ánh xạ CHỈ-BÓP-MẶT — vùng ảnh hưởng tính trên nó, để một nét Liquify kéo
    nền ở xa mặt không bị tấm nền tĩnh đè mất (Liquify được phép kéo nền, §E3). Nét Liquify vẽ
    ĐÈ vào đúng vùng bóp mặt thì phần nền của nét bị vá lấn — ca hiếm, chấp nhận và ghi sổ.

    Mọi mảng theo-khung chỉ dựng TRONG HỘP vùng ảnh hưởng (bbox lượng tử 64px) — ở preview phần
    việc mỗi khung là remap alpha + ba phép trộn trên hộp quanh mặt, không phải trên cả khung.
    """
    h, w = bgr.shape[:2]
    ipd = max(float(face.ipd), 1e-6)

    a = _vien_alpha(mc, (h, w))
    if a is None:
        return cu, {"applied": False, "reason": "khong_co_segment"}
    bd = _vien_band(mc, (h, w), ipd)
    if bd is None:
        return cu, {"applied": False, "reason": "khong_co_vien"}

    # ── Vùng ảnh hưởng: nơi trường BÓP MẶT thật sự dịch — tính ở lưới thưa cho rẻ ─────────
    st = _VIEN_ZONE_BUOC
    xs = np.arange(0, w, st, dtype=np.float32)[None, :]
    ys = np.arange(0, h, st, dtype=np.float32)[:, None]
    mag = np.hypot(mx_rs[::st, ::st] - xs, my_rs[::st, ::st] - ys)
    z = (mag > _VIEN_ZONE_NGUONG_IPD * ipd).astype(np.float32)
    if not z.any():
        return cu, {"applied": False, "reason": "truong_dich_qua_nho"}
    sigma_px = max(1.0, _VIEN_ZONE_SIGMA_IPD * ipd)
    z = cv2.GaussianBlur(z, (0, 0), max(0.5, sigma_px / st))

    # ── Hộp vùng ảnh hưởng, lượng tử 64px: kéo một thanh thì hộp chỉ đổi vài lần chứ không
    # mỗi khung, nên các mảnh cache theo hộp (dải mềm) không bị dựng lại liên tục ──────────
    ysz, xsz = np.nonzero(z > 0.02)
    le = int(3 * sigma_px) + 2 * st
    by0 = max(0, (int(ysz.min()) * st - le)) // 64 * 64
    bx0 = max(0, (int(xsz.min()) * st - le)) // 64 * 64
    by1 = min(h, -(-(int(ysz.max()) * st + st + le) // 64) * 64)
    bx1 = min(w, -(-(int(xsz.max()) * st + st + le) // 64) * 64)
    sub = (slice(by0, by1), slice(bx0, bx1))
    bh, bw = by1 - by0, bx1 - bx0

    zone = cv2.resize(z[by0 // st: -(-by1 // st), bx0 // st: -(-bx1 // st)],
                      (bw, bh), interpolation=cv2.INTER_LINEAR)[..., None]

    # ── Viền MỚI: alpha đi qua đúng ánh xạ cuối của ảnh — chỉ trong hộp ───────────────────
    a_w = cv2.remap(a, np.ascontiguousarray(mx[sub]), np.ascontiguousarray(my[sub]),
                    interpolation=cv2.INTER_LINEAR,
                    borderMode=cv2.BORDER_REPLICATE)[..., None]

    # ── Tấm nền tĩnh trong hộp: khổ thật ngoài dải, phần vá phóng từ lưới cố định ─────────
    plate_va = _vien_plate(bgr, mc, bd)
    scale = bd["scale"]
    if scale >= 1.0:
        va_bb = plate_va[sub]
        band_bb = bd["band"][sub].astype(np.float32)
    else:
        wy0, wy1 = int(round(by0 * scale)), int(round(by1 * scale))
        wx0, wx1 = int(round(bx0 * scale)), int(round(bx1 * scale))
        va_bb = cv2.resize(plate_va[wy0:wy1, wx0:wx1], (bw, bh),
                           interpolation=cv2.INTER_LINEAR)
        band_bb = cv2.resize(bd["band"][wy0:wy1, wx0:wx1].astype(np.float32), (bw, bh),
                             interpolation=cv2.INTER_LINEAR)

    def _dai_mem():
        # Mép dán phần vá làm mềm nhẹ (cùng cỡ 5px @1600) — che đường ranh giữa kết cấu vá
        # phóng lên và nền khổ thật.
        k = _vien_le(max(h, w) / 320)
        return cv2.GaussianBlur(band_bb, (k, k), 0)[..., None]

    band_mem = mc._memo(f"vien_lop6:bandmem:{by0}:{by1}:{bx0}:{bx1}", _dai_mem)

    # (PERF 27/08, TRÙNG BIT) Các công thức trộn dưới đây giữ NGUYÊN VĂN từng phép và thứ tự
    # phép tính — chỉ đổi «tạo mảng mới rồi cộng» thành `out=`/`+=` trên chính toán hạng đã
    # chết, vì với float32 thì `a += b` và `a + b` làm tròn y hệt nhau. Ở khổ preview, khối
    # này là ~20/22 ms của MỖI khung kéo thanh — bớt mảng tạm là bớt đúng chỗ nóng nhất.
    # This blend reads only corresponding pixels. Slice all seven inputs together; spatial
    # resize/blur/remap stays outside pmap. Parallel rows retain every float32 rounding step.
    cu[sub] = core.pmap(_vien_tron_dai, cu[sub], bgr[sub], va_bb, band_mem, a_w,
                        a[sub][..., None], zone)
    return cu, {"applied": True, "box": (by0, by1, bx0, bx1),
                "plate_grid": bd["kich_thuoc_va"]}


def warp(bgr: np.ndarray, face: Face, p: ReshapeParams, t: EngineTuning,
         mc: MaskCache, lq: LiquifyParams | None = None, *,
         gpu: bool = False, face_size_local: bool = False,
         headpose_canonical: bool = False, tail_subject: bool = False,
         eye_exact: bool = False) -> np.ndarray:
    """
    Áp toàn bộ biến dạng. MỘT lần lấy mẫu duy nhất.

    Slider đổi HÌNH mắt giữ mống mắt rigid nhưng cho nó đi theo chuyển động hợp lệ; slider đổi
    khoảng cách mắt dời cả mắt + mống mắt như một khối. Phóng giãn con ngươi theo mí cho ra mắt
    búp bê, còn đóng đinh con ngươi khi cả mắt dịch chuyển cũng sai giải phẫu.

    `lq` là nét Liquify vẽ tay; khi có nét, chúng được hợp vào cùng một ánh xạ chứ không remap
    lần hai (xem khối ghi chú ngay trên).

    `gpu=True` = «lời gọi này thuộc đường XEM TRƯỚC, được phép giải MLS trên Metal nếu cờ
    `RETOUCH_GPU=1` và máy có `mlx`». MẶC ĐỊNH `False`, và mặc định đó chính là bảo đảm rằng
    ĐƯỜNG XUẤT ở nguyên trên CPU: `_render_full` gọi `apply(quality="exact")` và không ai
    trên đường đó truyền `gpu` — muốn đi GPU phải khai ra bằng tay, không thể đi nhầm vào.

    TỪ BẢN VÁ «VIỀN LỚP 6» (Đại ca duyệt 02/08): khung CÓ warp không còn trùng bit với các bản
    trước — nền quanh viền được giữ đứng yên CÓ CHỦ ĐÍCH, baseline corpus của các khung ấy phải
    accept lại kèm reason. Khung KHÔNG warp vẫn trùng bit tuyệt đối (thoát ở `is_identity` phía
    trên, trước mọi mã vá viền — test 1.3 + mục «lớp 6» của test_reshape_regression chứng minh).
    """
    requested_p = p
    p = normalize_params(p)
    normalized = normalization_diagnostics(requested_p, p)
    if is_identity(p):
        if normalized:
            LAST_GUARD["reshape_normalized_values"] = normalized
        # Không có bóp mặt thì không có gì để hợp — nhưng nét Liquify vẫn phải chạy. Đi qua
        # đường riêng, và nếu cũng không có nét thì `liquify_warp` trả thẳng `bgr`.
        return liquify_warp(bgr, lq)

    h, w = bgr.shape[:2]

    # GIẢI THEO NHÓM, BẢO VỆ THEO NHÓM, rồi mới cộng field. Đây là chỗ sửa lỗi thị giác mà
    # Jacobian không bắt được: một mask cực đại chung cho phép Mouth mượn vùng Face và kéo cằm;
    # một MLS chung bắt các target chồng nhau nội suy cứng và sinh chuỗi múi trên silhouette.
    #
    # Ảnh vẫn chỉ được lấy mẫu MỘT LẦN ở cuối hàm. Ta không warp nối tiếp từng nhóm.
    # ── Ô NHỚ TRƯỜNG WARP CUỐI — cho MỌI cú kéo KHÔNG phải bóp mặt ────────────────────────
    # Kéo thanh Làm mềm da hay Phơi sáng thì trường warp không đổi một phần tỉ nào (đo được
    # `max|Δmx| = 0.0000000000`, có đối chứng: đổi `face_width_l` cho 4.98), nhưng bản trước
    # vẫn dựng lại từ đầu — 41,8 ms giải + bảo vệ cộng 33,4 ms hàng rào tô-pô = 75 ms ném đi
    # mỗi khung. Đo cả khung: kéo da tốn 211,7 ms thay vì 48,5 — gấp 4,4 lần.
    #
    # `_disp_key` băm khổ + chữ ký NỘI DUNG của mặt + toàn bộ params + tuning. Thêm chữ ký của
    # `MaskCache` vì mặt nạ bảo vệ đọc PIXEL ảnh, thứ `_disp_key` không nhìn thấy — `id(mc)`
    # KHÔNG dùng được (địa chỉ vừa thu hồi được cấp lại, bẫy đã ghi ở `_face_sig`), nên băm nội
    # dung một lần rồi gắn lên chính đối tượng: một lần mỗi phiên, không phải mỗi khung.
    #
    # Chỉ bật ở khổ XEM TRƯỚC. Đường export đi một tham số một lần nên ô nhớ không mua được gì,
    # còn hai mảng cỡ ảnh ở 45 MP là 360 MB — đúng lời cảnh báo RAM ở khối `_DISP_MEMO`.
    #
    # `gpu_on` NẰM TRONG KHOÁ, cùng lý do đã ghi ở `gpu_dang_dung()`: ô này khoá theo khổ ảnh,
    # mà ảnh nguồn nhỏ hơn 1600 px thì khổ xem trước BẰNG khổ xuất. Không có nhãn này thì lượt
    # xuất của một tấm ảnh nhỏ sẽ dùng lại trường warp mà lượt xem trước vừa tính trên GPU —
    # đo được ảnh xuất lệch 1/255 trên 0,0041 % pixel, IM LẶNG, không một dòng báo.
    #
    # GIÁ CỦA NHÃN, đo 07/08 trên ảnh 1200 px với CỜ BẬT: lượt xuất không nhặt lại được memo
    # của lượt xem trước nữa nên chậm gần gấp đôi (1126 → 2517 ms · 1420 → 2478 · 1406 → 2693).
    # ĐÚNG VÀ CỐ Ý: đắt một lần lúc bấm Xuất còn hơn ảnh giao cho khách mang trường warp của
    # một đường xấp xỉ. Ảnh nguồn > 1600 px không dính (hai khổ vốn đã khác, khoá vốn đã lệch).
    # Cờ tắt (mặc định) cũng không dính — nhãn hai bên cùng False.
    gpu_on = gpu_dang_dung(gpu)
    face_size_local = bool(face_size_local and p.face_size)
    headpose_canonical = bool(headpose_canonical and any(
        float(getattr(p, key)) != 0. for key in HEADPOSE_KEYS))
    warp_key = None
    hit = None
    if _memo_slots((h, w)) > 1:
        warp_key = (_disp_key((h, w), face, p, t), _mask_sig(mc), gpu_on, face_size_local, headpose_canonical,
                    bool(tail_subject), bool(eye_exact))
        hit = _DISP_MEMO.get(warp_key)

    if hit is not None:
        # `meta` phải là BẢN SAO: người gọi bên dưới còn nhét thêm khoá vào nó, mà mục trong ô
        # nhớ thì dùng lại cho khung sau — sửa tại chỗ là để khung sau thừa kế rác của khung này.
        mx, my, meta_cached, group_details = hit
        meta = dict(meta_cached)
    else:
        mx, my, group_details = _grouped_protected_displacement((h, w), face, p, t, mc,
                                                                gpu=gpu_on, face_size_local=face_size_local,
                                                                headpose_canonical=headpose_canonical,
                                                                tail_subject=tail_subject,
                                                                eye_exact=eye_exact)

        # HÀNG RÀO TÔ-PÔ, chạy SAU bảo vệ. Phải sau, vì chính phép nhân mặt nạ cũng sinh được
        # nếp gấp: đo được `cheekbone+chin` cho trường MLS sạch hoàn toàn (raw = 0) mà sau khi
        # nhân mặt nạ lại có 28 pixel Jacobian âm.
        mx, my, meta = finalize_displacement(mx, my, face, p,
                                              headpose_canonical=headpose_canonical)
        if warp_key is not None:
            # Cất TRƯỚC khi hợp Liquify: nét Liquify đổi theo từng lần vẽ, không nằm trong khoá.
            # Hai mảng đã là kết quả cuối của hàng rào nên chúng bất biến từ đây — nhưng khoá
            # chỉ-đọc để một người gọi tương lai không sửa tại chỗ mục đang nằm trong ô nhớ.
            mx.flags.writeable = False
            my.flags.writeable = False
            _DISP_MEMO.put(warp_key, (mx, my, dict(meta), group_details), (h, w))
    meta["reshape_solver"] = "grouped_mls"
    # Khai RA khi khung này giải trên Metal — không có cách nào khác để nhìn thấy điều đó từ
    # ngoài. Chỉ thêm khoá khi THẬT SỰ dùng GPU: cờ tắt (mặc định) thì payload `/preview` không
    # mọc thêm một khoá nào, tức không có gì để một người đọc payload phải học lại.
    if gpu_on:
        meta["reshape_gpu"] = "mlx"
    meta["reshape_groups"] = group_details
    if normalized:
        meta["reshape_normalized_values"] = normalized
    if p.symmetrize:
        meta["symmetry_pose_factor"] = round(
            anatomy.symmetry_pose_factor(float(getattr(face, "yaw", 0.0) or 0.0)),
            5,
        )

    # Giữ ánh xạ CHỈ-BÓP-MẶT trước khi hợp Liquify — «vá viền» tính vùng ảnh hưởng trên nó,
    # để nét Liquify kéo nền (quyền của người dùng, §E3) không bị tấm nền tĩnh đè mất.
    mx_rs, my_rs = mx, my
    lq_map = liquify_map((h, w), lq)
    if lq_map is not None:
        mx, my = _compose(mx, my, lq_map[0], lq_map[1])
        meta["liquify_strokes"] = sum(1 for s in (lq.strokes if lq else []) if s.enabled)
        meta["liquify_digest"] = liquify.stroke_digest(lq)
    LAST_GUARD.update(meta)

    out = cv2.remap(bgr, mx, my, interpolation=cv2.INTER_CUBIC,
                    borderMode=cv2.BORDER_REPLICATE)

    # ── LỚP 6 «VÁ VIỀN»: nền không còn bị kéo trôi theo má khi bóp — xem khối ghi chú trên ──
    # Chỉ chạm khung CÓ warp (đã qua cổng `is_identity` ở đầu hàm) và chỉ ảnh float chuẩn của
    # pipeline; hỏng giữa chừng thì trả nguyên khung warp cũ — bóp mặt không bao giờ chết vì
    # bộ vá viền.
    if VIEN_LOP6_BAT and bgr.dtype == np.float32:
        try:
            out, ghi_chu = _vien_lop6_ghep(out, bgr, face, mx, my, mx_rs, my_rs, mc)
        except Exception as exc:
            ghi_chu = {"applied": False, "reason": f"loi:{type(exc).__name__}"}
        LAST_GUARD["vien_lop6"] = ghi_chu
    return out
