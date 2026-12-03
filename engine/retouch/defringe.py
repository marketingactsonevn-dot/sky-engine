# -*- coding: utf-8 -*-
"""
KHỬ VIỀN MÀU / QUANG SAI SẮC (HM-RT-23, §Q-3) — tím/hồng và xanh lục quanh mép tương phản cao.

Nguyên tắc tham khảo `PF_correct_RT` (RawTherapee — học nguyên lý, viết lại theo cách SKY bằng
Lab + cv2/numpy, không chép mã):
  1. **Chỉ xử lý dải quang sai cạnh mép tương phản sáng**: đo năng lượng cạnh trên kênh L (`|L − G(L)|`)
     rồi nở mềm theo bán kính tỉ lệ với cạnh dài (`r_px = radius × max(H, W) / 1600`). Vùng phẳng không
     bao giờ bị chạm.
  2. **Định vị đỉnh sắc tím (`+a, −b`) và lục (`−a, +b`) cục bộ** so với nền sắc độ rộng hơn
     (`a_ref, b_ref = G(a, 2.5·r_px), G(b, 2.5·r_px)`): chỉ triệt phần vượt sắc cục bộ nằm ngay cạnh
     mép tương phản, KHÔNG làm xám các vật thể tím/xanh lớn có màu đồng nhất.
  3. **Bảo vệ da & môi**: nhân với `(1 − protect)` từ vùng mặt (`masks.face_oval` làm mềm) cộng cổng
     bảo vệ tông da ấm (`a > 0, b > 4`), nên môi hồng và mép da mặt không bao giờ bị mất sắc.
  4. **Giữ nguyên kênh sáng L**: chỉ kéo `(a, b)` về `(a_ref, b_ref)`, giữ nguyên độ nét từng pixel.
  5. **Mặc định 0 ⇒ trả CHÍNH mảng vào** (identity từng bit cho mọi preset cũ).
"""
from __future__ import annotations

import math
from typing import Any

import cv2
import numpy as np

from . import core, masks

REF_EDGE_PX = 1600.0
RADIUS_MIN = 0.5
RADIUS_MAX = 5.0
RADIUS_DEFAULT = 1.5


def amount_of(p: Any) -> float:
    if p is None:
        return 0.0
    try:
        v = float(getattr(p, "defringe", 0.0))
    except (TypeError, ValueError):
        return 0.0
    if not math.isfinite(v) or v <= 0.0:
        return 0.0
    return min(1.0, v / 100.0)


def radius_of(p: Any) -> float:
    if p is None:
        return RADIUS_DEFAULT
    try:
        v = float(getattr(p, "defringe_radius", RADIUS_DEFAULT))
    except (TypeError, ValueError):
        return RADIUS_DEFAULT
    if not math.isfinite(v):
        return RADIUS_DEFAULT
    return max(RADIUS_MIN, min(RADIUS_MAX, v))


def touched(p: Any) -> bool:
    return amount_of(p) > 0.0


def _build_protect(shape: tuple[int, int], faces: Any) -> np.ndarray | None:
    """Mặt nạ bảo vệ da mặt & môi (0..1) từ danh sách khuôn mặt đã dò — nhanh (~1 ms)."""
    if not faces:
        return None
    h, w = shape
    prot = np.zeros((h, w), dtype=np.float32)
    any_face = False
    for f in faces:
        try:
            ov = masks.face_oval((h, w), f)
            sig = max(2.0, float(getattr(f, "ipd", 80.0)) * 0.04)
            np.maximum(prot, masks.feather(ov, sig), out=prot)
            any_face = True
        except Exception:                                       # noqa: BLE001
            continue
    return prot if any_face else None


def apply(bgr: np.ndarray, p: Any, faces: Any = None,
          protect: np.ndarray | None = None) -> np.ndarray:
    """Khử viền màu tím/lục quanh mép tương phản cao. Trả `bgr` gốc khi `defringe <= 0`."""
    amt = amount_of(p)
    if amt <= 0.0:
        return bgr
    h, w = int(bgr.shape[0]), int(bgr.shape[1])
    if h < 4 or w < 4:
        return bgr

    r_ref = radius_of(p)
    r_px = max(1.2, r_ref * (float(max(h, w)) / REF_EDGE_PX))

    src = np.clip(bgr.astype(np.float32, copy=False), 0.0, 1.0)
    lab = core.to_lab(src)
    L = np.ascontiguousarray(lab[:, :, 0])
    a = np.ascontiguousarray(lab[:, :, 1])
    b = np.ascontiguousarray(lab[:, :, 2])

    # 1. Cổng cạnh sáng: viền quang sai chỉ xuất hiện sát ranh tương phản sáng/tối.
    L_blur = cv2.GaussianBlur(L, (0, 0), max(1.2, r_px * 1.2), borderType=cv2.BORDER_REFLECT_101)
    edge = np.abs(L - L_blur)
    del L_blur
    edge_band = cv2.GaussianBlur(edge, (0, 0), max(1.2, r_px * 1.2), borderType=cv2.BORDER_REFLECT_101)
    del edge
    # Mép tương phản ≥ 2.5 đơn vị L bắt đầu mở cổng, đạt đầy ở ~11 đơn vị L.
    w_edge = np.clip((edge_band - np.float32(2.0)) / np.float32(9.0), 0.0, 1.0)
    del edge_band
    if float(w_edge.max()) < 1e-4:
        return bgr

    # 2. Nền sắc độ đủ rộng (≥ 4.5 px, 3.5× bán kính viền) để tách vệt quang sai hẹp khỏi nền trung tính
    #    hoặc mảng màu đồng nhất rộng (trong mảng màu rộng, a ≈ a_ref ⇒ da ≈ 0 ⇒ không bị mất màu).
    sig_ref = max(4.5, r_px * 3.5)
    a_ref = cv2.GaussianBlur(a, (0, 0), sig_ref, borderType=cv2.BORDER_REFLECT_101)
    b_ref = cv2.GaussianBlur(b, (0, 0), sig_ref, borderType=cv2.BORDER_REFLECT_101)
    da = a - a_ref
    db = b - b_ref

    # Quang sai dọc trục tím/magenta (+a, −b) và xanh lục/cyan (−a, +b):
    # chỉ ăn nơi độ lệch sắc độ cục bộ dương ở đúng góc phần tư của quang sai.
    purple = np.maximum(da, 0.0) * 0.65 + np.maximum(-db, 0.0) * 0.85
    # Đòi hỏi màu tuyệt đối thật sự nghiêng tím/magenta (không ăn vùng vàng/nâu ấm).
    purple_hue = np.clip((a - b * np.float32(0.5) - np.float32(4.0)) / np.float32(18.0), 0.0, 1.0)
    green = np.maximum(-da, 0.0) * 0.85 + np.maximum(db, 0.0) * 0.45
    green_hue = np.clip((-a + b * np.float32(0.35) - np.float32(4.0)) / np.float32(18.0), 0.0, 1.0)

    score = np.maximum(purple * purple_hue, green * green_hue)
    del da, db, purple, purple_hue, green, green_hue
    w_chroma = np.clip((score - np.float32(3.0)) / np.float32(18.0), 0.0, 1.0)
    del score

    w_fringe = w_edge * w_chroma * np.float32(amt)
    del w_edge, w_chroma

    # 3. Bảo vệ da & môi: vùng mặt + cổng màu da ấm/môi tự nhiên (a ∈ [4..36], b ∈ [4..36]).
    skin_warm = (
        np.clip((a - np.float32(2.0)) / np.float32(8.0), 0.0, 1.0)
        * np.clip((b - np.float32(3.0)) / np.float32(8.0), 0.0, 1.0)
        * np.clip((np.float32(42.0) - a) / np.float32(12.0), 0.0, 1.0)
    )
    w_fringe *= (np.float32(1.0) - skin_warm * np.float32(0.85))
    del skin_warm

    prot = protect if protect is not None else _build_protect((h, w), faces)
    if prot is not None and prot.shape[:2] == (h, w):
        w_fringe *= (np.float32(1.0) - np.clip(prot.astype(np.float32, copy=False), 0.0, 1.0))

    if float(w_fringe.max()) < 1e-4:
        return bgr

    # Chuyển trực tiếp trong Lab (giữ nguyên L, chỉ kéo a/b về nền sắc độ), nhưng CHỈ ghi lên các
    # pixel thật sự có viền (`w_fringe > 1e-4`) để mọi pixel sạch hoặc vùng bảo vệ da/môi giữ
    # TRÙNG BIT ảnh gốc (không nhiễu khứ hồi BGR↔Lab).
    a_new = a + (a_ref - a) * w_fringe
    b_new = b + (b_ref - b) * w_fringe
    del a_ref, b_ref
    bgr_new = np.clip(core.from_lab(np.stack([L, a_new, b_new], axis=-1)), 0.0, 1.0).astype(np.float32)
    return np.where((w_fringe > np.float32(1e-4))[..., None], bgr_new, src)
