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

    f32 = bgr if bgr.dtype == np.float32 else bgr.astype(np.float32)
    lab = core.to_lab(np.clip(f32, 0.0, 1.0))
    L = np.ascontiguousarray(lab[:, :, 0])
    a = np.ascontiguousarray(lab[:, :, 1])
    b = np.ascontiguousarray(lab[:, :, 2])
    del lab

    # 1. Cổng cạnh sáng: viền quang sai chỉ xuất hiện sát ranh tương phản sáng/tối.
    sig_edge = max(1.2, r_px * 1.2)
    tmp = cv2.GaussianBlur(L, (0, 0), sig_edge, borderType=cv2.BORDER_REFLECT_101)
    np.subtract(L, tmp, out=tmp)
    np.abs(tmp, out=tmp)
    w_edge = cv2.GaussianBlur(tmp, (0, 0), sig_edge, borderType=cv2.BORDER_REFLECT_101)
    del tmp
    # Mép tương phản ≥ 2.0 đơn vị L bắt đầu mở cổng, đạt đầy ở ~11 đơn vị L.
    w_edge -= np.float32(2.0)
    w_edge *= np.float32(1.0 / 9.0)
    np.clip(w_edge, 0.0, 1.0, out=w_edge)
    if float(w_edge.max()) < 1e-4:
        return bgr

    # 2. Nền sắc độ đủ rộng (≥ 4.5 px, 3.5× bán kính viền) để tách vệt quang sai hẹp khỏi nền trung tính
    #    hoặc mảng màu đồng nhất rộng (trong mảng màu rộng, a ≈ a_ref ⇒ da ≈ 0 ⇒ không bị mất màu).
    #    Khi σ ≥ 8 px (ảnh 12–45 MP), nền thấp tần rất mượt nên lọc ở 1/2 khổ rồi nội suy lại nhanh ~4×
    #    mà sai số phổ không đáng kể (< 0,05 đơn vị Lab).
    sig_ref = max(4.5, r_px * 3.5)
    if sig_ref >= 8.0 and h >= 64 and w >= 64:
        hw, hh = max(1, w // 2), max(1, h // 2)
        a_ref = cv2.resize(
            cv2.GaussianBlur(cv2.resize(a, (hw, hh), interpolation=cv2.INTER_AREA),
                             (0, 0), sig_ref * 0.5, borderType=cv2.BORDER_REFLECT_101),
            (w, h), interpolation=cv2.INTER_LINEAR)
        b_ref = cv2.resize(
            cv2.GaussianBlur(cv2.resize(b, (hw, hh), interpolation=cv2.INTER_AREA),
                             (0, 0), sig_ref * 0.5, borderType=cv2.BORDER_REFLECT_101),
            (w, h), interpolation=cv2.INTER_LINEAR)
    else:
        a_ref = cv2.GaussianBlur(a, (0, 0), sig_ref, borderType=cv2.BORDER_REFLECT_101)
        b_ref = cv2.GaussianBlur(b, (0, 0), sig_ref, borderType=cv2.BORDER_REFLECT_101)
    da = a - a_ref
    db = b - b_ref

    # Quang sai dọc trục tím/magenta (+a, −b) và xanh lục/cyan (−a, +b): tính tuần tự tại chỗ để
    # tránh giữ 7 mảng float32 toàn khung đồng thời trên ảnh 24–45 MP.
    score = np.maximum(da, np.float32(0.0))
    score *= np.float32(0.65)
    tmp = np.minimum(db, np.float32(0.0))
    tmp *= np.float32(-0.85)
    score += tmp
    # Đòi hỏi màu tuyệt đối thật sự nghiêng tím/magenta (không ăn vùng vàng/nâu ấm).
    np.multiply(b, np.float32(-0.5), out=tmp)
    tmp += a
    tmp -= np.float32(4.0)
    tmp *= np.float32(1.0 / 18.0)
    np.clip(tmp, 0.0, 1.0, out=tmp)
    score *= tmp

    green = np.minimum(da, np.float32(0.0))
    del da
    green *= np.float32(-0.85)
    np.maximum(db, np.float32(0.0), out=tmp)
    del db
    tmp *= np.float32(0.45)
    green += tmp
    np.multiply(b, np.float32(0.35), out=tmp)
    tmp -= a
    tmp -= np.float32(4.0)
    tmp *= np.float32(1.0 / 18.0)
    np.clip(tmp, 0.0, 1.0, out=tmp)
    green *= tmp
    np.maximum(score, green, out=score)
    del green

    score -= np.float32(3.0)
    score *= np.float32(1.0 / 18.0)
    np.clip(score, 0.0, 1.0, out=score)

    w_fringe = w_edge
    w_fringe *= score
    w_fringe *= np.float32(amt)
    del score

    # 3. Bảo vệ da & môi: vùng mặt + cổng màu da ấm/môi tự nhiên (a ∈ [2..42], b > 3).
    np.subtract(a, np.float32(2.0), out=tmp)
    tmp *= np.float32(1.0 / 8.0)
    np.clip(tmp, 0.0, 1.0, out=tmp)
    skin_warm = tmp.copy()
    np.subtract(b, np.float32(3.0), out=tmp)
    tmp *= np.float32(1.0 / 8.0)
    np.clip(tmp, 0.0, 1.0, out=tmp)
    skin_warm *= tmp
    np.subtract(np.float32(42.0), a, out=tmp)
    tmp *= np.float32(1.0 / 12.0)
    np.clip(tmp, 0.0, 1.0, out=tmp)
    skin_warm *= tmp
    del tmp
    skin_warm *= np.float32(-0.85)
    skin_warm += np.float32(1.0)
    w_fringe *= skin_warm
    del skin_warm

    prot = protect if protect is not None else _build_protect((h, w), faces)
    if prot is not None and prot.shape[:2] == (h, w):
        w_fringe *= (np.float32(1.0) - np.clip(prot.astype(np.float32, copy=False), 0.0, 1.0))

    mask = w_fringe > np.float32(1e-4)
    if not mask.any():
        return bgr

    # Chỉ chạy `from_lab` trên đúng các pixel thật sự mang viền quang sai (thường 0,5–5% khung) để:
    #   (1) tránh cấp 4 mảng BGR 3 kênh (~1,1 GB ở 24 MP / ~2,1 GB ở 45 MP),
    #   (2) giữ TRÙNG BIT mọi pixel sạch — kể cả vùng vượt sáng `> 1.0` giữa chuỗi màu (không clip oan).
    w_m = w_fringe[mask]
    lab_m = np.empty((1, int(w_m.size), 3), dtype=np.float32)
    lab_m[0, :, 0] = L[mask]
    lab_m[0, :, 1] = a[mask] + (a_ref[mask] - a[mask]) * w_m
    lab_m[0, :, 2] = b[mask] + (b_ref[mask] - b[mask]) * w_m
    del L, a, b, a_ref, b_ref, w_fringe, w_m
    bgr_m = np.clip(core.from_lab(lab_m)[0], 0.0, 1.0)
    del lab_m
    out = f32.copy()
    out[mask] = bgr_m
    return out
