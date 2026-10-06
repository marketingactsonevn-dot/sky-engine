"""
ĐEN TRẮNG TRỘN SÁU KÊNH kiểu Photoshop + phủ màu (sepia / cyanotype) — HM-RT-05.

KHÔNG PHẢI KHỬ BÃO HOÀ. Mỗi pixel là `min` phần xám + `(mid − min)` phần MÀU PHỤ (vàng / lục lam / hồng
tía — tổ hợp hai kênh sáng nhất) + `(max − mid)` phần MÀU CHÍNH (đỏ / lục / lam — kênh sáng nhất). Đổi
trọng số của từng họ màu là đổi MỨC XÁM mà họ màu ấy thành:

    xám = mn + (md − mn) · w[phụ] + (mx − md) · w[chính]

Với bộ số Photoshop (đỏ 40 · vàng 60 · lục 40 · lục lam 60 · lam 20 · hồng tía 80): đỏ thuần ra 0,40
(102/255), vàng thuần 0,60, xám giữ nguyên chính nó ở MỌI bộ trọng số (mn = md = mx). Da (đỏ + vàng) và
lá cây (lục) tách nhau — thứ một phép theo độ sáng làm phẳng. Kéo Reds/Yellows lên là da sáng và mịn hơn.

TÍNH TRÊN DỮ LIỆU GAMMA (sRGB, như ảnh người dùng đang nhìn), KHÔNG trên tuyến tính — để các con số
khớp Photoshop và bộ tham chiếu. Đầu vào kẹp về [0, 1] (bước chạy trước làm nét, khi ảnh có thể còn
vượt trần hợp lệ) và mức xám kẹp [0, 1], đúng như bản 8-bit tham chiếu.

PHỦ MÀU giữ độ sáng: màu phủ là màu HSL có sắc `tint_hue`, độ đậm `tint_sat`, và LIGHTNESS = đúng mức
xám. Sắc cố định cho cả ảnh nên phần màu rút về một vector hằng: kênh = xám + C·(k_kênh − ½), với
C = (1 − |2·xám − 1|)·S — ở hai đầu đen/trắng C = 0 nên đen vẫn đen, trắng vẫn trắng.

ĐỨNG Ở ĐÂU TRONG CHUỖI — `pipeline._hoan_thien_muon`, sau phông và sau look «cuối chuỗi», trước làm nét.
Đặt trong `color.apply` là sai: son, má, nhuộm tóc, phông chạy SAU bước màu và tô màu lại lên ảnh xám
(đo HM-RT-31, 24/09: LUT đen trắng ở bước màu + son đỏ ⇒ môi C* 43–47).

NGUỒN — công thức phân rã mn/md/mx, bộ số mặc định, khoảng −200…300 và phép phủ màu giữ L học từ
Compositor (MIT) `Compositor/Rendering/AdjustPixels.c` (`adjust_black_white`) và
`Compositor/Document/ImageAdjustments.swift` (`BlackWhiteSettings`), viết lại thành numpy vector hoá:

    MIT License — Copyright (c) 2026 Wonder Assembly LLC
    Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
    associated documentation files (the "Software"), to deal in the Software without restriction,
    including without limitation the rights to use, copy, modify, merge, publish, distribute,
    sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions: The above copyright notice and this
    permission notice shall be included in all copies or substantial portions of the Software.
    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
    NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
    NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES
    OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
    CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

Bộ preset của RawTherapee (GPL-3) KHÔNG chép; preset nhanh của SKY nằm ở app (`BW_PRESETS`).
"""
from __future__ import annotations

import math

import numpy as np

from . import core
from .params import BwParams

#: Khoảng trọng số, % — như Photoshop / tham chiếu. Ngoài khoảng ⇒ kẹp.
TRONG_SO_MIN, TRONG_SO_MAX = -200.0, 300.0
#: Thứ tự sáu kênh trong mọi bảng của module (và của app `BW_CHANNELS`).
KENH = ("reds", "yellows", "greens", "cyans", "blues", "magentas")


def _so(v, mac_dinh: float) -> float:
    """Số hữu hạn hoặc mặc định — preset sửa tay có thể gửi NaN/chuỗi rác."""
    try:
        f = float(v)
    except (TypeError, ValueError):
        return mac_dinh
    return f if math.isfinite(f) else mac_dinh


def trong_so(p: BwParams) -> tuple[float, ...]:
    """Sáu trọng số (phân số, đã kẹp) theo `KENH`."""
    goc = BwParams()
    return tuple(min(TRONG_SO_MAX, max(TRONG_SO_MIN, _so(getattr(p, k), getattr(goc, k)))) / 100.0
                 for k in KENH)


def touched(p: BwParams | None) -> bool:
    """Bước có chạy không: bật VÀ cường độ > 0. Tắt ⇒ `pipeline` không gọi `apply` — trùng bit."""
    return p is not None and bool(p.on) and core.norm(_so(p.amount, 100.0)) > 0.0


def _vector_phu(hue: float) -> np.ndarray:
    """(k_b, k_g, k_r) ∈ [0, 1] của sắc `hue` — sáu cung HSL, thứ tự BGR."""
    hp = (hue % 360.0) / 60.0
    x = 1.0 - abs(hp % 2.0 - 1.0)
    r, g, b = ((1, x, 0), (x, 1, 0), (0, 1, x), (0, x, 1), (x, 0, 1), (1, 0, x))[min(int(hp), 5)]
    return np.array([b, g, r], np.float32)


def _than(bgr: np.ndarray, w: tuple[float, ...], k: np.ndarray | None, s: float, a: float) -> np.ndarray:
    """Phép TỪNG PIXEL (cho `pmap`): xám theo sáu trọng số → phủ màu → pha cường độ."""
    wr, wy, wg, wc, wb, wm = (np.float32(v) for v in w)
    x = np.clip(bgr, 0.0, 1.0)
    b, g, r = x[..., 0], x[..., 1], x[..., 2]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    md = r + g + b - mx - mn
    # Nhánh y như bản tham chiếu (hoà nhau ưu tiên đỏ → lục → lam); ở chỗ hoà thì hệ số nhân của nhánh
    # bằng 0 (mx = md hoặc md = mn) nên hàm LIÊN TỤC qua mọi ranh giới cung.
    la_r, la_g = mx == r, mx == g
    w_chinh = np.where(la_r, wr, np.where(la_g, wg, wb))
    w_phu = np.where(la_r, np.where(g >= b, wy, wm),
                     np.where(la_g, np.where(r >= b, wy, wc), np.where(g >= r, wc, wm)))
    xam = np.clip(mn + (md - mn) * w_phu + (mx - md) * w_chinh, 0.0, 1.0)[..., None]
    if k is not None:
        c = (1.0 - np.abs(2.0 * xam - 1.0)) * np.float32(s)
        ra = np.clip(xam + c * (k - np.float32(0.5)), 0.0, 1.0)
    else:
        ra = np.broadcast_to(xam, bgr.shape)
    ra = ra.astype(np.float32, copy=False)
    if a >= 1.0:
        return np.ascontiguousarray(ra)
    af = np.float32(a)
    return bgr * (np.float32(1.0) - af) + ra * af


def apply(bgr: np.ndarray, p: BwParams) -> np.ndarray:
    """Ảnh float32 BGR 0..1 (gamma) → đen trắng theo `p`. Trả mảng MỚI; `touched(p)` sai ⇒ trả nguyên `bgr`."""
    if not touched(p):
        return bgr
    s = min(100.0, max(0.0, _so(p.tint_sat, 0.0))) / 100.0
    k = _vector_phu(_so(p.tint_hue, 40.0)) if s > 0.0 else None
    a = core.norm(_so(p.amount, 100.0))
    w = trong_so(p)
    return core.pmap(lambda v: _than(v, w, k, s, a), np.ascontiguousarray(bgr, dtype=np.float32))
