"""
LỚP CHỈNH CỤC BỘ — gradient tuyến tính / tròn-elip, mỗi lớp một bộ thanh RIÊNG (HM-RT-08, pha 1).

Việc cho Boss: tối dần trời/sàn bằng một dải gradient, sáng riêng mặt cô dâu bằng một vòng elip, ấm riêng
phông — những việc hằng ngày của «Linear/Radial Gradient» bên Lightroom mà trước hôm nay SKY chỉ làm được bằng
cọ nhân hiệu ứng theo nhóm (`localmask.py`), tức phải TÔ tay cả một vùng trời.

MỞ RỘNG SCHEMA SẴN CÓ, KHÔNG DỰNG HỆ MẶT NẠ THỨ HAI. Lớp nằm trong `LocalParams.layers` — cạnh
`LocalParams.strokes` — nên đi đúng đường của nét cọ: lưu theo TỪNG ẢNH (quyết định 25 của Boss: không đi
preset, không có tên trong `SECTION_SCOPE`), vào khoá đoạn chân dung qua `pipeline._local_key_prefix`, toạ độ
tỉ lệ 0..1 ở khung CHƯA biến đổi hình học (cùng chuẩn `brushStrokes.ts`/`khungNet.ts`).

HÌNH HỌC (toạ độ tỉ lệ ⇒ khung xem 1600 và bản xuất 45 MP cho CÙNG một mặt nạ):
  · `linear` — hai điểm A=(x0,y0), B=(x1,y1) theo tỉ lệ W/H. Hiệu ứng ĐẦY ĐỦ ở phía A, tắt hẳn từ B trở
    đi, chuyển tiếp cos giữa hai đường vuông góc qua A và B (đúng quy ước Lightroom: kéo từ chỗ muốn đậm).
  · `radial` — tâm (cx,cy) theo tỉ lệ W/H; hai bán trục rx, ry theo tỉ lệ CẠNH DÀI (cùng đơn vị
    `MaskStroke.radius`, nên hình tròn vẫn tròn trên ảnh dọc lẫn ngang); `angle` độ, quay trong hệ pixel
    (y hướng xuống ⇒ góc dương quay THUẬN chiều kim đồng hồ trên màn hình); `feather` 0..100 = phần bán
    kính dành cho dải chuyển tiếp, đo từ mép vào. Hiệu ứng ở TRONG elip; `invert` lật ra ngoài.
  Chuyển tiếp cos `0,5·(1 + cos πt)` — học công thức elip + chuyển tiếp của RawTherapee (GPL-3,
  `rtengine/iplocallab.cc`, khối tính hệ số chuyển tiếp của spot elip) và bộ lọc chuyển sắc
  (`rtengine/iptransform.cc`, graduated filter), viết lại theo SKY — không chép cấu trúc. Đạo hàm 0 ở hai
  đầu ⇒ mặt nạ không để lại bậc.

PHÉP MÀU CỦA LỚP (pha 1: bốn thanh — phơi sáng, nhiệt độ, sắc thái, độ bão hoà), chạy trên ÁNH SÁNG
TUYẾN TÍNH, đúng thứ tự đoạn tuyến tính của `color` (wb → exposure → saturation):
  · nhiệt độ/sắc thái: vector hệ số của CHÍNH `color.wb_gain` (một nguồn với thanh toàn cục, ống hút và
    Tự cân màu), nội suy theo mặt nạ `1 + m·(g − 1)` — bằng đúng trộn tuyến tính «ảnh gốc ↔ ảnh đã WB»;
  · phơi sáng: `2^(ev·m)` — nội suy trong KHẨU, không trộn tuyến tính: mép gradient ND −2 EV ở m = 0,5
    phải là −1 EV như kính lọc thật (trộn tuyến tính cho −0,68 EV);
  · độ bão hoà: `lum + chroma·(1 + s·m)` — công thức của `color.saturation` khi vibrance 0, nhân theo m.
Nhiều lớp áp NỐI TIẾP theo thứ tự danh sách (lớp sau thấy kết quả lớp trước), một lần linear/gamma cho cả
chồng. Pixel mọi mặt nạ = 0 trả ĐÚNG giá trị vào (trùng bit ngoài vùng lớp).

VỊ TRÍ TRONG CHUỖI: sau bước `color` (lớp chỉnh trên ảnh đã chỉnh màu toàn cục — như mask của Lightroom
đứng sau Basic), TRƯỚC khử nhiễu và mọi bước chân dung (bước da đọc màu da để dựng mask — xem khối «MÀU» của
`pipeline._portrait`). Bước `step("localadj")` — tám chỗ khai bước đã đi đủ (HM-RT-32).

MẶC ĐỊNH = IDENTITY: `layers` rỗng (mọi ảnh/phiên/preset cũ) ⇒ `touched` False ⇒ bước không chạy, pixel trùng
bit. Lớp tắt, lớp mọi thanh 0, lớp hình suy biến (bán trục < 0,5 px, hai điểm trùng) cũng không chạy.

Pha 2 (còn nợ): cọ trong lớp (dùng lại `localmask`), mặt nạ phạm vi ΔE/H-C-L tính trên ảnh NGUỒN, spot loại
trừ, thêm contrast/highlights/shadows/clarity.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

from . import core

# `color` nhập MUỘN (trong hàm): `params` → `localmask` → module này; `color` lại nhập `params` ⇒ vòng.

#: Hai loại hình pha 1. Loại lạ (preset từ bản sau có «brush») ⇒ lớp nằm im, không nổ.
KINDS = ("linear", "radial")

#: Bốn thanh của pha 1 — tên trùng tên trường. Thêm thanh ⇒ thêm vào đây (cổng `touched` đọc chung).
VALUE_FIELDS = ("exposure", "temperature", "tint", "saturation")

#: Trần phơi sáng của lớp (khẩu) — cùng trần `color.exposure`.
EV_MAX = 5.0


@dataclass
class LocalLayer:
    """MỘT lớp chỉnh cục bộ. Phẳng (không lồng) — cùng lệ `MaskStroke`, dễ đông lạnh vào khoá đệm."""

    #: Id ổn định do app cấp (chọn lớp trên UI). Engine không đọc.
    id: str = ""
    #: "linear" | "radial".
    kind: str = "radial"
    enabled: bool = True
    #: Lật mặt nạ (radial: áp NGOÀI elip; linear: áp phía B).
    invert: bool = False
    # ── radial ─────────────────────────────────────────────────────────────────────────────────
    #: Tâm, tỉ lệ 0..1 theo W / H.
    cx: float = 0.5
    cy: float = 0.5
    #: Hai bán trục, tỉ lệ CẠNH DÀI.
    rx: float = 0.2
    ry: float = 0.2
    #: Góc quay của trục rx, độ.
    angle: float = 0.0
    #: Độ mềm mép 0..100 — phần bán kính dành cho dải chuyển tiếp.
    feather: float = 50.0
    # ── linear ─────────────────────────────────────────────────────────────────────────────────
    #: Điểm A (hiệu ứng đầy đủ) và B (hết hiệu ứng), tỉ lệ 0..1 theo W / H.
    x0: float = 0.5
    y0: float = 0.25
    x1: float = 0.5
    y1: float = 0.6
    # ── bộ thanh riêng của lớp (pha 1) ─────────────────────────────────────────────────────────
    #: Khẩu, −5..5.
    exposure: float = 0.0
    #: −100..100, cùng thang thanh toàn cục.
    temperature: float = 0.0
    tint: float = 0.0
    saturation: float = 0.0
    # ── mặt nạ phạm vi độ sáng (pha 2) ─────────────────────────────────────────────────────────
    #: Dải độ sáng 0..100 áp dụng lớp (mặc định 0..100 = tắt, trùng bit hoàn toàn bản pha 1).
    luma_min: float = 0.0
    luma_max: float = 100.0
    #: Độ mượt hai biên dải sáng, 0..50 (theo thang 0..100 của luma).
    luma_smooth: float = 15.0


def _num(v, mac_dinh: float = 0.0) -> float:
    """Số hữu hạn hoặc mặc định — JSON sửa tay không được làm nổ bước màu."""
    try:
        x = float(v)
    except (TypeError, ValueError):
        return mac_dinh
    return x if math.isfinite(x) else mac_dinh


def _co_gia_tri(ly: LocalLayer) -> bool:
    return any(abs(_num(getattr(ly, f, 0.0))) > 1e-9 for f in VALUE_FIELDS)


def _co_hinh(ly: LocalLayer) -> bool:
    """Hình có diện tích ở hệ TỈ LỆ (không phụ thuộc khổ): elip hai bán trục > 0, gradient hai điểm khác nhau.
    Ngưỡng pixel (< 0,5 px) còn một lớp nữa ở `_hinh` — ở đó lớp vẫn nằm im, chỉ là bước đã được gọi."""
    if ly.kind == "radial":
        return abs(_num(ly.rx)) > 0.0 and abs(_num(ly.ry)) > 0.0
    return (_num(ly.x0, 0.5), _num(ly.y0, 0.25)) != (_num(ly.x1, 0.5), _num(ly.y1, 0.6))


def layers_of(p) -> list[LocalLayer]:
    """Lớp SỐNG (bật, loại biết, có ít nhất một thanh ≠ 0, hình có diện tích). `getattr` phòng thủ: params có thể tới từ
    `from_dict` của bản app cũ (không có `layers`) — khi đó trả []."""
    if p is None:
        return []
    return [ly for ly in (getattr(p, "layers", None) or [])
            if isinstance(ly, LocalLayer) and bool(ly.enabled) and ly.kind in KINDS and _co_gia_tri(ly)
            and _co_hinh(ly)]


def touched(p) -> bool:
    """Bước có việc không. False ⇒ `pipeline` không gọi `apply` — ảnh cũ trùng bit."""
    return bool(layers_of(p))


# =================================================================================================
# MẶT NẠ — MỘT hàm cho khung xem, bản xuất và bộ kiểm
# =================================================================================================


@dataclass
class _Hinh:
    """Hình học của một lớp đã đổi sang pixel của MỘT khổ ảnh — dựng một lần mỗi lượt `apply`."""

    kind: str
    invert: bool
    # radial
    cx: float = 0.0
    cy: float = 0.0
    cos_a: float = 1.0
    sin_a: float = 0.0
    inv_rx: float = 0.0
    inv_ry: float = 0.0
    inner: float = 0.0
    #: Hàng [y_lo, y_hi) và cột [x_lo, x_hi) mà mặt nạ (chưa lật) có thể ≠ 0 — cho phép bỏ phần không chạm.
    #: Gradient và elip lật phủ cả khung (hộp vô hạn).
    y_lo: int = 0
    y_hi: int = 0
    x_lo: int = -1 << 30
    x_hi: int = 1 << 30
    # linear
    ax: float = 0.0
    ay: float = 0.0
    ux: float = 0.0
    uy: float = 0.0


def _hinh(ly: LocalLayer, w: int, h: int) -> "_Hinh | None":
    """Pixel hoá hình học. None = hình suy biến (lớp nằm im)."""
    dai = float(max(w, h))
    if ly.kind == "radial":
        rx = abs(_num(ly.rx)) * dai
        ry = abs(_num(ly.ry)) * dai
        if rx < 0.5 or ry < 0.5:
            return None
        cx = _num(ly.cx, 0.5) * w
        cy = _num(ly.cy, 0.5) * h
        a = math.radians(_num(ly.angle))
        f = min(max(_num(ly.feather, 50.0), 0.0), 100.0) / 100.0
        # Mép cứng (feather 0) vẫn giữ ~1 px khử răng cưa — tính theo bán trục NHỎ, đơn vị «d».
        f = max(f, 1.0 / min(rx, ry))
        # Hộp của elip quay: nửa chiều cao = sqrt((rx·sin a)² + (ry·cos a)²), nửa bề ngang tương tự. Elip LẬT phủ
        # cả khung ⇒ hộp vô hạn (không bỏ được gì).
        hh = math.sqrt((rx * math.sin(a)) ** 2 + (ry * math.cos(a)) ** 2)
        hw = math.sqrt((rx * math.cos(a)) ** 2 + (ry * math.sin(a)) ** 2)
        lat = bool(ly.invert)
        vo = 1 << 30
        return _Hinh("radial", lat, cx=cx, cy=cy, cos_a=math.cos(a), sin_a=math.sin(a),
                     inv_rx=1.0 / rx, inv_ry=1.0 / ry, inner=max(0.0, 1.0 - min(f, 1.0)),
                     y_lo=-vo if lat else int(math.floor(cy - hh - 1)), y_hi=vo if lat else int(math.ceil(cy + hh + 1)),
                     x_lo=-vo if lat else int(math.floor(cx - hw - 1)), x_hi=vo if lat else int(math.ceil(cx + hw + 1)))
    if ly.kind == "linear":
        ax, ay = _num(ly.x0, 0.5) * w, _num(ly.y0, 0.25) * h
        bx, by = _num(ly.x1, 0.5) * w, _num(ly.y1, 0.6) * h
        dx, dy = bx - ax, by - ay
        n2 = dx * dx + dy * dy
        if n2 < 1.0:
            return None
        return _Hinh("linear", bool(ly.invert), ax=ax, ay=ay, ux=dx / n2, uy=dy / n2,
                     y_lo=-1 << 30, y_hi=1 << 30)
    return None


def _chuyen_tiep(t: np.ndarray) -> np.ndarray:
    """t kẹp 0..1 → 1..0 theo cos (đạo hàm 0 ở hai đầu)."""
    np.clip(t, 0.0, 1.0, out=t)
    t *= np.float32(math.pi)
    np.cos(t, out=t)
    t += 1.0
    t *= 0.5
    return t


def _cham(hn: _Hinh, y0: int, n: int) -> bool:
    """Hàng [y0, y0+n) có thể có mặt nạ ≠ 0 không."""
    return not (y0 + n <= hn.y_lo or y0 >= hn.y_hi)


def _mask_rows(hn: _Hinh, y0: int, n: int, w: int, x0: int = 0, x1: "int | None" = None) -> "np.ndarray | None":
    """Mặt nạ float32 (n, x1 − x0) cho hàng [y0, y0+n) × cột [x0, x1) (mặc định cả bề ngang `w`). None = toàn 0
    (chỉ khi chưa lật). Toạ độ tâm pixel TUYỆT ĐỐI ⇒ cắt theo dải/cột trùng bit bản cả khung."""
    if not _cham(hn, y0, n):
        return None
    x1 = w if x1 is None else x1
    ys = (np.arange(y0, y0 + n, dtype=np.float32) + 0.5)[:, None]
    xs = (np.arange(x0, x1, dtype=np.float32) + 0.5)[None, :]
    if hn.kind == "radial":
        dx = xs - np.float32(hn.cx)
        dy = ys - np.float32(hn.cy)
        u = (dx * np.float32(hn.cos_a) + dy * np.float32(hn.sin_a)) * np.float32(hn.inv_rx)
        v = (dy * np.float32(hn.cos_a) - dx * np.float32(hn.sin_a)) * np.float32(hn.inv_ry)
        d = np.sqrt(u * u + v * v)
        m = _chuyen_tiep((d - np.float32(hn.inner)) * np.float32(1.0 / max(1.0 - hn.inner, 1e-6)))
    else:
        t = (xs - np.float32(hn.ax)) * np.float32(hn.ux) + (ys - np.float32(hn.ay)) * np.float32(hn.uy)
        m = _chuyen_tiep(np.ascontiguousarray(t, dtype=np.float32))
    if hn.invert:
        m = 1.0 - m
    return m.astype(np.float32, copy=False)


def mask(shape: tuple[int, int], ly: LocalLayer) -> np.ndarray:
    """Mặt nạ đầy khung của MỘT lớp (bộ kiểm, lớp phủ chẩn đoán). Cùng `_mask_rows` với `apply`."""
    h, w = int(shape[0]), int(shape[1])
    hn = _hinh(ly, w, h)
    if hn is None:
        return np.zeros((h, w), np.float32)
    m = _mask_rows(hn, 0, h, w)
    return np.zeros((h, w), np.float32) if m is None else m


# =================================================================================================
# ÁP
# =================================================================================================


def _luma_range_mask(a: np.ndarray, l_min: float, l_max: float, l_smooth: float,
                     *, lum_cache: "np.ndarray | None" = None) -> "np.ndarray | None":
    """Mặt nạ phạm vi độ sáng (0..1) tính trên ảnh vào `a` (BGR float32 0..1). None khi tắt (0..100)."""
    lo = min(max(l_min, 0.0), 100.0)
    hi = min(max(l_max, 0.0), 100.0)
    if lo <= 0.0 and hi >= 100.0:
        return None
    if lo > hi:
        lo, hi = hi, lo
    # Độ sáng sRGB chuẩn Rec.709 trên thang 0..100 (tái dùng `lum_cache` khi nhiều lớp chung một dải).
    lum = lum_cache if lum_cache is not None else (
        np.float32(7.22) * a[..., 0]
        + np.float32(71.52) * a[..., 1]
        + np.float32(21.26) * a[..., 2]
    )
    sm = max(0.5, min(max(l_smooth, 0.0), 50.0))
    inv_2sm = np.float32(1.0 / (2.0 * sm))
    m: "np.ndarray | None" = None
    if lo > 0.0:
        u = np.subtract(lum, np.float32(lo - sm))
        u *= inv_2sm
        np.clip(u, 0.0, 1.0, out=u)
        m = u * u * (np.float32(3.0) - np.float32(2.0) * u)
    if hi < 100.0:
        u = np.subtract(np.float32(hi + sm), lum)
        u *= inv_2sm
        np.clip(u, 0.0, 1.0, out=u)
        hi_m = u * u * (np.float32(3.0) - np.float32(2.0) * u)
        if m is None:
            m = hi_m
        else:
            m *= hi_m
    return m if m is not None else np.ones(lum.shape, dtype=np.float32)


def _chuan_bi(ly: LocalLayer, w: int, h: int):
    from . import color
    hn = _hinh(ly, w, h)
    if hn is None:
        return None
    gain = color.wb_gain(_num(ly.temperature), _num(ly.tint))
    ev = float(np.clip(_num(ly.exposure), -EV_MAX, EV_MAX))
    s = core.bipolar(_num(ly.saturation))
    if gain is None and ev == 0.0 and s == 0.0:
        return None
    l_min = _num(getattr(ly, "luma_min", 0.0), 0.0)
    l_max = _num(getattr(ly, "luma_max", 100.0), 100.0)
    l_smooth = _num(getattr(ly, "luma_smooth", 15.0), 15.0)
    return hn, (None if gain is None else (gain - 1.0).astype(np.float32)), ev, s, l_min, l_max, l_smooth


def apply(bgr: np.ndarray, p) -> np.ndarray:
    """
    Áp mọi lớp sống lên ảnh float32 BGR 0..1 (đã gamma). Trả MẢNG MỚI; không lớp nào ⇒ trả đúng `bgr`.

    Chạy theo dải ngang (`core.pmap`, phép từng pixel — mặt nạ tính theo toạ độ hàng tuyệt đối nên chia dải
    trùng bit). Dải không chạm lớp nào (elip chưa lật nằm ngoài dải) trả thẳng dữ liệu vào.
    """
    from . import color
    h, w = bgr.shape[:2]
    prep = [x for x in (_chuan_bi(ly, w, h) for ly in layers_of(p)) if x is not None]
    if not prep:
        return bgr
    hang = np.arange(h, dtype=np.int32).reshape(h, 1)

    def dai(a_day: np.ndarray, yy: np.ndarray) -> np.ndarray:
        y0, n = int(yy[0, 0]), int(a_day.shape[0])
        song = [x for x in prep if _cham(x[0], y0, n)]
        if not song:
            return a_day
        # Chỉ xử lý dải cột mà các lớp chạm tới (elip nhỏ trên ảnh 45 MP: một mảnh thay vì cả bề ngang).
        x0 = max(0, min(x[0].x_lo for x in song))
        x1 = min(w, max(x[0].x_hi for x in song))
        if x1 <= x0:
            return a_day
        a = a_day[:, x0:x1]
        # Tính luma sRGB tối đa MỘT lần cho cả dải khi có ít nhất một lớp bật phạm vi độ sáng.
        lum_cache: "np.ndarray | None" = None
        if any(x[4] > 0.0 or x[5] < 100.0 for x in song):
            lum_cache = (
                np.float32(7.22) * a[..., 0]
                + np.float32(71.52) * a[..., 1]
                + np.float32(21.26) * a[..., 2]
            )
        ms = []
        for hn, g, ev, s, l_min, l_max, l_smooth in song:
            m = _mask_rows(hn, y0, n, w, x0, x1)
            if m is None:
                continue
            rm = _luma_range_mask(a, l_min, l_max, l_smooth, lum_cache=lum_cache)
            if rm is not None:
                m *= rm
            ms.append((m, g, ev, s))
        del lum_cache
        if not ms:
            return a_day
        lin = core.linear(a)
        cham = np.zeros((n, x1 - x0), np.float32)
        for m, g, ev, s in ms:
            np.maximum(cham, m, out=cham)
            if g is not None:
                lin *= 1.0 + m[..., None] * g
            if ev != 0.0:
                lin *= np.exp2(np.float32(ev) * m)[..., None]
            if s != 0.0:
                lum = color.luminance(lin)[..., None]
                lin -= lum
                lin *= 1.0 + np.float32(s) * m[..., None]
                lin += lum
        ra = np.clip(core.gamma(np.clip(lin, 0.0, 1.0)), 0.0, 1.0).astype(np.float32, copy=False)
        # Ngoài mọi mặt nạ: trả ĐÚNG pixel vào (vòng linear→gamma lệch ~1e-7 — không để nó lọt ra).
        ngoai = cham <= 0.0
        if ngoai.any():
            ra[ngoai] = a[ngoai]
        if x0 == 0 and x1 == w:
            return ra
        kq = a_day.copy()
        kq[:, x0:x1] = ra
        return kq

    return core.pmap(dai, bgr, hang)
