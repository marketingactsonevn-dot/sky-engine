# -*- coding: utf-8 -*-
"""
VÁ «GIỮ VÂN DA» — `healing` mode `van` (HM-RT-12).

=================================================================================================
VÌ SAO CÓ CHẾ ĐỘ THỨ BẢY
=================================================================================================
`quick` là KHUẾCH TÁN (Telea) rồi rắc hạt giả đo từ vành: chỗ vá hết mụn nhưng mịn kiểu nhựa, và hạt
Gauss trắng không phải lỗ chân lông. `clone` giữ vân thật nhưng bắt người dùng Alt+bấm chọn nguồn.
Chế độ này làm việc của Spot Healing Brush «Content-Aware» trong Photoshop: TỰ tìm quanh vết một mảnh
da có VÀNH khớp nhất, chép vân THẬT của mảnh đó vào, rồi cộng một MÀNG LAPLACE trơn để tông ở mép
khớp tuyệt đối. Rà một lần, không chọn gì, không chờ model.

Ba kiểu (`HealStroke.kieu`) — đúng ba lựa chọn «Type» của Photoshop:
    ""     vân thật   24 hướng × 5 khoảng cách, vành khớp nhất thắng (mặc định)
    "gan"  lân cận    chỉ 2 khoảng cách gần, mảnh gần thắng khi hoà — cho vết sát mắt/môi/tóc,
                      nơi mảnh xa dễ mang chi tiết lạ về
    "tao"  tạo vân    không chép mảnh: màng trơn + hạt có biên độ = RMS chi tiết vành × 0,9

=================================================================================================
NGUỒN — Compositor (MIT), PORT SANG C FLOAT32
=================================================================================================
Lõi là `native/heal_pixels.c`, port từ `Compositor/Compositor/Rendering/HealPixels.c` (MIT, notice
chép trong file C). Không viết lại bằng numpy: màng Laplace là Gauss–Seidel/SOR — tuần tự theo bản
chất, numpy không vector hoá được mà không đổi thuật toán. Nạp bằng ctypes đúng khuôn
`mmapalloc` (thư viện arm64 ký ad-hoc trong `native/`, `dong-goi-engine.sh` chép cả `retouch/`).
THIẾU THƯ VIỆN ⇒ `kha_dung()` False ⇒ `/health` KHÔNG khai cờ `healVan` ⇒ nút mờ kèm lý do; nét `van`
đã có trong preset thì `healing.apply` rơi về `quick` (cùng lẽ `ai` khi LaMa vắng — trả ảnh y nguyên
là nuốt công người dùng).

=================================================================================================
XEM THỬ = XUẤT: CHỌN MẢNH Ở LƯỚI CHUẨN, KHÔNG Ở KHỔ ĐANG DỰNG
=================================================================================================
Bản gốc chấm điểm ở khổ đang chạy. Ở SKY cùng một nét chạy ở 1598 px (khung xem) và 8192 px (xuất):
vân ở hai khổ khác nhau thì mảnh «khớp nhất» có thể khác nhau — người dùng duyệt mảnh A, khách nhận
mảnh B. Nên mảnh được CHỌN ở LƯỚI CHUẨN = khổ khung xem (`core.proxy_size(…, CANON_PX)`, đúng hàm
`Session` dùng để dựng khung xem): khung xem chọn ngay trên chính nó; bản xuất thu vùng quanh vết về
lưới ấy, chọn, rồi phóng offset và chỉ TINH CHỈNH ±nửa-pixel-chuẩn ở khổ thật (khớp pha vân lặp
mà không đổi mảnh). Vành (`ring`) cũng tính ở lưới chuẩn rồi phóng — bản gốc kẹp cứng [2, 16] px ở
khổ đang chạy, tức hai khổ hai vành khác tỉ lệ.

Hạt («tạo vân») băm theo toạ độ ảnh đầy đủ + seed băm từ NÉT: hai lượt dựng cùng công thức trùng bit
(ô đệm, test), khác bản gốc lấy seed ngẫu nhiên mỗi lần.
"""
from __future__ import annotations

import ctypes
import hashlib
import logging
import math
import sys
import threading
from pathlib import Path

import cv2
import numpy as np

from . import core

_LOG = logging.getLogger(__name__)

#: Cạnh dài của lưới chuẩn — PHẢI bằng `pipeline.PREVIEW_MAX` (khung xem). Không import từ pipeline
#: (vòng import pipeline → healing → đây); `tests/test_heal_van.py` canh hai số bằng nhau.
CANON_PX = 1600

#: Ba kiểu, khớp `HealStroke.kieu`. Giá trị lạ ⇒ vân thật (preset bản sau mở được ở bản trước).
KIEU = ("", "gan", "tao")

#: Vành quanh vết ở lưới chuẩn = cạnh vết / 8, kẹp [2, 16] px — y bản gốc (`HealPixels.c:122-124`).
RING_CHIA = 8
RING_MIN = 2
RING_MAX = 16
#: Khoảng cách xa nhất của ứng viên, theo hộp làm việc (`factors[4]` trong C).
XA_NHAT = 2.8
#: Tinh chỉnh ở lưới chuẩn (px) — y bản gốc (`HealPixels.c:180-181`).
TINH_CHUAN = 3
#: Trọng số phạt LỆCH VÂN khi chấm mảnh (SKY thêm vào công thức Compositor — xem `heal_score` trong C):
#: điểm vành × (1 + HE_VAN·|ln(năng lượng chi tiết mảnh / vành)|). 0 = công thức gốc.
#: CHỐT BẰNG BÀN ĐO (`bench/do_heal_van.py`, 30 vết 12–60 px trên 6 ảnh 45 MP, 24/09): độ lệch vân
#: trung bình |ln(tỉ lệ dải lỗ chân lông lõi/vành so với da gốc)| 0,53 (gốc) → 0,37 (1) → 0,36 (2)
#: → 0,37 (4); tỉ lệ vết trong [0,7; 1,4] 43% → 53% → 60% → 53%; ΔE tông lõi 0,67 → 0,72 → 0,68;
#: mép 0,26 → 0,22 → 0,18. Khung xem ↔ xuất chọn trùng mảnh 30/30 ở cả 0, 1, 2.
HE_VAN = 2.0

#: Lựa chọn của nét `van` gần nhất (chẩn đoán + phép đo khớp khung xem ↔ xuất; cùng loại
#: `inpaint_lama.LAST_MS`). `ox_c`/`oy_c` theo lưới chuẩn, `ox`/`oy` theo khổ thật.
LAN_CUOI: dict = {}

_ABI = 1
_LIB: "ctypes.CDLL | None" = None
_DA_THU = False
_LOCK = threading.Lock()
_FP = ctypes.POINTER(ctypes.c_float)


def _duong_dylib() -> Path:
    return Path(__file__).resolve().parent / "native" / "libheal.dylib"


def _nap() -> "ctypes.CDLL | None":
    """Nạp MỘT lần mỗi tiến trình; lỗi gì cũng chỉ ghi log và trả None — tính năng tắt, engine chạy."""
    global _LIB, _DA_THU
    if _DA_THU:
        return _LIB
    with _LOCK:
        if _DA_THU:
            return _LIB
        try:
            p = _duong_dylib()
            if sys.platform != "darwin" or not p.is_file():
                _LOG.info("heal_van: không có %s — chế độ «giữ vân da» tắt", p.name)
            else:
                lib = ctypes.CDLL(str(p))
                lib.sky_heal_abi.restype = ctypes.c_int
                if lib.sky_heal_abi() != _ABI:
                    _LOG.warning("heal_van: ABI %d ≠ %d — không dùng", lib.sky_heal_abi(), _ABI)
                else:
                    L, I, U = ctypes.c_long, ctypes.c_int, ctypes.c_uint32
                    lib.sky_heal_tim.argtypes = [_FP, L, L, L, _FP, L, I, I, L, ctypes.c_double,
                                                 ctypes.POINTER(L), ctypes.POINTER(L)]
                    lib.sky_heal_tim.restype = I
                    lib.sky_heal_va.argtypes = [_FP, L, L, L, _FP, L, I, L, L,
                                                ctypes.c_float, U, L, L, L]
                    lib.sky_heal_va.restype = I
                    _LIB = lib
        except Exception as exc:                   # noqa: BLE001 — tối ưu/tính năng, không được làm chết engine
            _LOG.warning("heal_van: không nạp được (%s: %s)", type(exc).__name__, exc)
            _LIB = None
        _DA_THU = True
        return _LIB


def kha_dung() -> bool:
    """Engine làm được chế độ `van` không — `/health` khai cờ `healVan` theo đúng câu này."""
    return _nap() is not None


def chuan_kieu(v) -> str:
    s = str(v or "")
    return s if s in KIEU else ""


def luoi_chuan(h: int, w: int) -> tuple[int, int]:
    """(h, w) của lưới chuẩn cho một ảnh (h, w). Ảnh cỡ khung xem (cạnh dài trong dải `proxy_size`
    được phép chọn) là CHÍNH NÓ; ảnh lớn hơn thu bằng đúng `proxy_size`; ảnh nhỏ hơn (khung nháp)
    phóng lên cạnh dài `CANON_PX`."""
    h, w = int(h), int(w)
    dai = max(h, w)
    if dai >= int(round(CANON_PX * (1.0 - core.PROXY_SLACK))):
        cw, ch = core.proxy_size(w, h, CANON_PX)
        return int(ch), int(cw)
    s = CANON_PX / float(dai)
    return max(1, int(round(h * s))), max(1, int(round(w * s)))


def seed_cua(stroke) -> int:
    """Seed hạt TẤT ĐỊNH theo nét — cùng nét, cùng hạt, ở mọi lượt dựng."""
    hs = hashlib.blake2b(digest_size=4)
    hs.update(np.asarray(getattr(stroke, "points", None) or [], np.float64).tobytes())
    hs.update(repr((float(getattr(stroke, "radius", 0.0) or 0.0),
                    chuan_kieu(getattr(stroke, "kieu", "")))).encode())
    return int.from_bytes(hs.digest(), "little")


def _hop_bao(m: np.ndarray) -> tuple[int, int, int, int] | None:
    ys = np.flatnonzero(m.any(axis=1))
    if ys.size == 0:
        return None
    xs = np.flatnonzero(m.any(axis=0))
    return int(xs[0]), int(ys[0]), int(xs[-1]) + 1, int(ys[-1]) + 1


def _con_tro(a: np.ndarray, y0: int, x0: int) -> tuple["ctypes._Pointer", int]:
    """Con trỏ float* tới pixel (y0, x0) của mảng HxWx3 float32 C-liền + bước hàng tính bằng float."""
    base = a.ctypes.data + (y0 * a.shape[1] + x0) * 3 * 4
    return ctypes.cast(base, _FP), a.shape[1] * 3


def _cov(shape: tuple[int, int], soft: np.ndarray, oy: int, ox: int) -> np.ndarray:
    """Mặt nạ vùng (float32 liền) với `soft` dán tại (oy, ox) — phần thò ra ngoài bị cắt."""
    c = np.zeros(shape, np.float32)
    h, w = soft.shape
    y0, x0 = max(0, oy), max(0, ox)
    y1, x1 = min(shape[0], oy + h), min(shape[1], ox + w)
    if y1 > y0 and x1 > x0:
        c[y0:y1, x0:x1] = soft[y0 - oy:y1 - oy, x0 - ox:x1 - ox]
    return c


def _tich_1d(a: np.ndarray, g0: int, c0: int, c1: int, sc: float, truc: int) -> np.ndarray:
    """
    Trung bình DIỆN TÍCH theo một trục: ô đích i ∈ [c0, c1) phủ đoạn nguồn [i·sc, (i+1)·sc) toạ độ
    ẢNH ĐẦY; `a` là mảnh nguồn bắt đầu ở toạ độ `g0` trên trục ấy. Tích phân của hàm bậc thang =
    tổng tiền tố nội suy tuyến tính ⇒ trọng số phân số ở hai đầu y như `INTER_AREA` của OpenCV.
    """
    n = a.shape[truc]
    S = np.cumsum(a, axis=truc, dtype=np.float64)
    S = np.concatenate([np.zeros_like(np.take(S, [0], axis=truc)), S], axis=truc)

    def C(u: np.ndarray) -> np.ndarray:
        u = np.clip(u, 0.0, float(n))
        k = np.minimum(np.floor(u).astype(np.int64), n - 1)
        f = (u - k)
        sh = [1] * a.ndim
        sh[truc] = -1
        return np.take(S, k, axis=truc) + f.reshape(sh) * np.take(a, k, axis=truc).astype(np.float64)

    i = np.arange(c0, c1, dtype=np.float64)
    return (C((i + 1.0) * sc - g0) - C(i * sc - g0)) / sc


def _thu_nhu_khung_xem(out: np.ndarray, cy0: int, cy1: int, cx0: int, cx1: int,
                       ch: int, cw: int) -> np.ndarray:
    """
    Vùng [cy0:cy1, cx0:cx1] của LƯỚI CHUẨN dựng từ ảnh đầy — TRÙNG khung xem tới ±1/255.

    Khung xem là `cv2.resize(ảnh 8-bit, proxy_size, INTER_AREA)` của CẢ ảnh (`pipeline._load`). Cắt
    vùng rồi `cv2.resize` cái mảnh thì lệch pha lấy mẫu (tỉ lệ mảnh ≠ tỉ lệ ảnh, gốc mảnh không rơi
    đúng biên ô) — đo trên demo_train_1: trung bình 0,39/255, đỉnh 9,5/255, và chừng ấy đủ lật một
    ca hoà điểm giữa hai mảnh (1/30 vết ở `HE_VAN` = 1). Nên tính ĐÚNG phép trung bình diện tích với
    toạ độ TOÀN ẢNH (`_tich_1d`, tách hai trục), rồi làm tròn về 8-bit như ảnh xem vốn đi qua.
    Làm theo DẢI hàng để một vùng lớn ở 45 MP không đẻ mảng float64 cả trăm MB.
    """
    H, W = out.shape[:2]
    sy, sx = H / float(ch), W / float(cw)
    if H % ch == 0 and W % cw == 0 and H // ch == W // cw:
        # Tỉ lệ NGUYÊN (vd 3196 → 1598): OpenCV đi nhánh nhanh riêng (trung bình khối, làm tròn
        # nửa-lên — khác nửa-chẵn của nhánh tổng quát, đo: 12,5% pixel lệch 1/255 nếu tính tay). Gốc
        # vùng rơi ĐÚNG biên khối nên gọi chính `cv2.resize` trên mảnh là trùng từng byte.
        k = H // ch
        m = np.rint(np.asarray(out[cy0 * k:cy1 * k, cx0 * k:cx1 * k], np.float32) * 255.0)
        m = cv2.resize(np.clip(m, 0, 255).astype(np.uint8), (cx1 - cx0, cy1 - cy0),
                       interpolation=cv2.INTER_AREA)
        return m.astype(np.float32) / 255.0
    fx0, fx1 = int(math.floor(cx0 * sx)), min(W, int(math.ceil(cx1 * sx)))
    ra = np.empty((cy1 - cy0, cx1 - cx0, out.shape[2]), np.float32)
    buoc = max(1, int(8_000_000 // max(1, (fx1 - fx0) * 3 * int(math.ceil(sy)))))
    for d0 in range(cy0, cy1, buoc):
        d1 = min(cy1, d0 + buoc)
        fy0, fy1 = int(math.floor(d0 * sy)), min(H, int(math.ceil(d1 * sy)))
        # Ảnh nguồn của khung xem là 8-bit: dựng lại đúng byte (`to_float` = byte/255) trước khi gộp.
        m = np.rint(np.asarray(out[fy0:fy1, fx0:fx1], np.float32) * 255.0)
        m = _tich_1d(m, fx0, cx0, cx1, sx, 1)
        m = _tich_1d(m, fy0, d0, d1, sy, 0)
        ra[d0 - cy0:d1 - cy0] = (np.clip(np.rint(m), 0, 255) / 255.0).astype(np.float32)
    return ra


def _ring_chuan(hop: tuple[int, int, int, int]) -> int:
    size = max(hop[2] - hop[0], hop[3] - hop[1])
    return int(min(RING_MAX, max(RING_MIN, round(size / RING_CHIA))))


def _tim_chuan(out: np.ndarray, stroke, kieu: str, lam_mask, ch: int, cw: int, made
               ) -> tuple[bool, int, int, int]:
    """
    Chọn mảnh ở LƯỚI CHUẨN. Trả (có mảnh, ox, oy, ring) — ox/oy/ring theo pixel lưới chuẩn. `ring`
    luôn trả (kể cả khi không có mảnh) vì khổ thật cần nó cho màng/hạt. `made` = mặt nạ khổ thật khi
    khổ thật CHÍNH LÀ lưới chuẩn (khung xem) — khỏi rasterise lại.
    """
    H, W = out.shape[:2]
    if (ch, cw) != (H, W):
        made = lam_mask((ch, cw), stroke)
    if made is None:
        return False, 0, 0, RING_MIN
    soft_c, box_c, _ = made
    hop = _hop_bao(soft_c > 0.0)
    if hop is None:
        return False, 0, 0, RING_MIN
    ring = _ring_chuan(hop)
    if kieu == "tao":
        return False, 0, 0, ring
    gx0, gy0 = box_c[1].start + hop[0], box_c[0].start + hop[1]
    gx1, gy1 = box_c[1].start + hop[2], box_c[0].start + hop[3]
    size = max(gx1 - gx0, gy1 - gy0)
    reach = int(math.ceil(XA_NHAT * (size + 2 * ring))) + ring + 2
    cx0, cy0 = max(0, gx0 - reach), max(0, gy0 - reach)
    cx1, cy1 = min(cw, gx1 + reach), min(ch, gy1 + reach)
    if (ch, cw) == (H, W):
        vung = np.ascontiguousarray(out[cy0:cy1, cx0:cx1], dtype=np.float32)
    elif ch < H:
        vung = _thu_nhu_khung_xem(out, cy0, cy1, cx0, cx1, ch, cw)
    else:
        # Ảnh NHỎ hơn lưới chuẩn: phóng vùng lên. Ảnh gốc nhỏ (< ~1584 px) thì khung xem và bản xuất
        # CÙNG khổ ⇒ cùng phép phóng ⇒ cùng mảnh. Một khung nhỏ hơn khung xem của cùng ảnh (nháp 898)
        # thì không khớp được từng pixel — đo 17–43% trùng mảnh (`bench/do_heal_van.py`); app hôm nay
        # không vá trên khung ấy (khung tương tác có neo bỏ bước heal).
        fy0, fy1 = int(round(cy0 * H / ch)), min(H, int(round(cy1 * H / ch)))
        fx0, fx1 = int(round(cx0 * W / cw)), min(W, int(round(cx1 * W / cw)))
        vung = cv2.resize(np.ascontiguousarray(out[fy0:fy1, fx0:fx1]), (cx1 - cx0, cy1 - cy0),
                          interpolation=cv2.INTER_LINEAR)
        vung = np.ascontiguousarray(vung, dtype=np.float32)
    cov = _cov(vung.shape[:2], soft_c, box_c[0].start - cy0, box_c[1].start - cx0)
    p, st = _con_tro(vung, 0, 0)
    ox, oy = ctypes.c_long(0), ctypes.c_long(0)
    r = _LIB.sky_heal_tim(p, vung.shape[1], vung.shape[0], st,
                          cov.ctypes.data_as(_FP), ring, 1 if kieu == "gan" else 0, 0, TINH_CHUAN,
                          float(HE_VAN), ctypes.byref(ox), ctypes.byref(oy))
    if r < 0:
        raise MemoryError("heal_van: sky_heal_tim hết bộ nhớ")
    return r == 1, int(ox.value), int(oy.value), ring


def va(out: np.ndarray, stroke, soft: np.ndarray, box: tuple[slice, slice], lam_mask) -> bool:
    """
    Vá MỘT nét `van` TẠI CHỖ trên `out` (bản copy `healing.apply` sở hữu). `soft`/`box` = mặt nạ
    khổ thật `apply` vừa dựng; `lam_mask(shape, stroke)` = `healing._stroke_mask` (dựng lại mặt nạ ở
    lưới chuẩn — rasterise lại từ toạ độ tỉ lệ chứ không thu mặt nạ, để khung xem và lưới chuẩn của
    bản xuất là CÙNG một mặt nạ). Trả False khi thư viện vắng — người gọi rơi về `quick`.
    """
    if _nap() is None or out.ndim != 3 or out.shape[2] != 3:
        return False                       # lõi C chỉ biết BGR 3 kênh — mảng khác đi đường `quick`
    H, W = out.shape[:2]
    kieu = chuan_kieu(getattr(stroke, "kieu", ""))
    ch, cw = luoi_chuan(H, W)
    cung_luoi = (ch, cw) == (H, W)

    co, ox_c, oy_c, ring_c = _tim_chuan(out, stroke, kieu, lam_mask, ch, cw, (soft, box, 0))

    hop = _hop_bao(soft > 0.0)
    if hop is None:
        return True
    gx0, gy0 = box[1].start + hop[0], box[0].start + hop[1]
    gx1, gy1 = box[1].start + hop[2], box[0].start + hop[3]
    ring = ring_c if cung_luoi else max(RING_MIN, int(round(ring_c * W / cw)))
    # Hộp làm việc (vết + vành) — C tự dựng lại y hệt từ `cov`; ở đây chỉ để khoanh VÙNG truyền vào.
    wx0, wy0 = max(0, gx0 - ring), max(0, gy0 - ring)
    wx1, wy1 = min(W, gx1 + ring), min(H, gy1 + ring)
    ox, oy, r_tinh = 0, 0, 0
    if co:
        if cung_luoi:
            ox, oy = ox_c, oy_c
        else:
            ox, oy = int(round(ox_c * W / cw)), int(round(oy_c * H / ch))
            r_tinh = max(1, int(math.ceil(0.5 * W / cw)))
    # Vùng = hộp làm việc ∪ mảnh nguồn (+ lề tinh chỉnh) + 1 px cho láng giềng của phép đo hạt.
    le = r_tinh + 1
    x0 = max(0, min(wx0, wx0 + ox) - le)
    y0 = max(0, min(wy0, wy0 + oy) - le)
    x1 = min(W, max(wx1, wx1 + ox) + le)
    y1 = min(H, max(wy1, wy1 + oy) + le)

    lien = out.dtype == np.float32 and out.flags.c_contiguous and out.ndim == 3 and out.shape[2] == 3
    if lien:
        buf, by, bx = out, y0, x0                  # KHÔNG chép: C ghi thẳng vào `out` (chỉ pixel HOLE)
    else:
        buf, by, bx = np.ascontiguousarray(out[y0:y1, x0:x1], dtype=np.float32), 0, 0
    p, st = _con_tro(buf, by, bx)
    cov = _cov((y1 - y0, x1 - x0), soft, box[0].start - y0, box[1].start - x0)
    cp = cov.ctypes.data_as(_FP)
    rw, rh = x1 - x0, y1 - y0

    if co and r_tinh > 0:
        # Khổ thật: CHỈ tinh chỉnh quanh offset đã phóng — không chọn lại mảnh.
        tx, ty = ctypes.c_long(ox), ctypes.c_long(oy)
        r = _LIB.sky_heal_tim(p, rw, rh, st, cp, ring, 1 if kieu == "gan" else 0, 1, r_tinh,
                              float(HE_VAN), ctypes.byref(tx), ctypes.byref(ty))
        if r < 0:
            raise MemoryError("heal_van: sky_heal_tim hết bộ nhớ")
        co = r == 1
        ox, oy = int(tx.value), int(ty.value)

    r = _LIB.sky_heal_va(p, rw, rh, st, cp, ring, 1 if co else 0, ox, oy, 1.0,
                         seed_cua(stroke), x0, y0, W)
    if r < 0:
        raise MemoryError("heal_van: sky_heal_va hết bộ nhớ")
    if not lien:
        out[y0:y1, x0:x1] = buf
    LAN_CUOI.update(co=bool(co), ox_c=ox_c, oy_c=oy_c, ring_c=ring_c, ox=ox, oy=oy, ring=ring,
                    luoi=(ch, cw))
    return True


__all__ = ["CANON_PX", "KIEU", "kha_dung", "chuan_kieu", "luoi_chuan", "seed_cua", "va"]
