"""
GIẢI MÃ SÂU — RAW không tự cháy vùng sáng + ảnh 16-bit giữ float tới lúc ghi (HM-RT-33 · HM-RT-28
lõi · HM-KT-28). CHỈ chạy cho công thức `pipeline_version >= 7`; công thức 1–6 đọc ảnh đúng
đường cũ (`core.imread` → uint8) từng bit.

=================================================================================================
VÌ SAO CÓ MODULE NÀY — SỐ ĐO TRƯỚC (engine/bench/do_raw_vaisang.py)
=================================================================================================
`core._imread_raw` gọi LibRaw với mặc định `no_auto_bright=False`: LibRaw dựng đường gamma với
«trắng» = mức mà 1 % pixel sáng nhất vượt qua (`auto_bright_thr` 0,01), tức CỐ Ý đẩy 1 % khung
lên 255. Váy trắng/voan chiếm đúng cỡ ấy. Trên .CR3 mẫu (M50): 60,9 % vùng sáng bị kẹp 255 trong
khi cảm biến chạm trần 0,0 % ⇒ toàn bộ vệt cháy do KHÂU GIẢI MÃ, dữ liệu vẫn còn trong file.
Tắt kéo sáng (`no_auto_bright`) thì hết cháy nhưng ảnh tối đi 20–32 L* — mọi preset lệch.

=================================================================================================
CÁCH LÀM — MỘT LẦN GIẢI MÃ, HAI NỬA TRỤC TÔNG
=================================================================================================
Giải MỘT lần ra 16-bit TUYẾN TÍNH (`no_auto_bright`, `gamma=(1,1)`) — đúng số liệu nội bộ của
LibRaw trước khâu gamma. Rồi dựng lại đường cong của chính LibRaw bằng numpy:

    1. hệ số kéo sáng `k` tính ĐÚNG luật LibRaw (biểu đồ 13-bit từng kênh, ngưỡng 1 %, lấy max
       qua kênh) — `_trang_libraw`;
    2. đường gamma BT.709 của LibRaw (2.222, 4.5) dựng ĐÚNG công thức `gamma_curve` của nó —
       `_gamma_libraw`. Đối chứng: dựng lại bản 8-bit hôm nay từ mảng tuyến tính này phải TRÙNG
       BIT với `raw.postprocess(output_bps=8)` (test_raw_vaisang.py, phép R2);
    3. KHÁC DUY NHẤT: phía trên ngưỡng vai `VAI_NGUONG`, kênh lớn nhất được NÉN (Reinhard mở
       rộng, điểm trắng = trần cảm biến tính theo `k`) và ba kênh nhân CÙNG hệ số ⇒ giữ sắc độ
       («hlCurve giữ hue» — học ý từ RawTherapee curves.cc, GPL-3, viết lại). Dưới ngưỡng, đường
       cong trùng đường cũ ⇒ tông giữa, da, preset phơi sáng không lệch.

Kết quả là float32 0..1 (không lượng tử 8-bit) — nửa «giữ float tới lúc ghi» của HM-RT-28 cho
nguồn RAW. Headroom > 1.0 cho Exposure/Highlights (bất biến 6 «float 0..1») CHƯA mở.

Ảnh TIFF/PNG 16-bit (HM-KT-28): đọc `IMREAD_ANYDEPTH` rồi chia 65 535. Có hồ sơ ICC khác sRGB ⇒
LittleCMS qua Pillow không làm 16-bit ổn ⇒ GIỮ đường cũ (8-bit + ICC) — sai màu còn tệ hơn mất
nửa bit.

THUMBNAIL (`/thumb`): app gửi kèm `params` (công thức của ảnh) ⇒ RAW công thức ≥ 7 đi `raw_vai_nho`
(cùng đường, khổ nửa `half_size`); không gửi / công thức 1–6 / nguồn khác RAW ⇒ bản giải mã cũ từng byte.
TIFF/PNG 16-bit giữ ô cũ: ô 8-bit JPEG không mang được nửa bit sâu (lệch ≤ 1 mức), đọc đủ khổ thì đắt.
"""
from __future__ import annotations

import io
from pathlib import Path
from typing import Any

import cv2
import numpy as np

#: Công thức đầu tiên dùng đường giải mã sâu — PIPELINE_VERSION 7 (hằng + bảng công thức sống ở MỘT chỗ, `params.py`).
#: Mở 26/09 (TAY-A20) sau khi bộ kiểm V1–V7 của `test_raw_vaisang.py` chạy với bản 7 THẬT trong `PIPELINE_VERSIONS`.
PV_GIAI_MA_SAU = 7

#: Chế độ giải mã — chuỗi rỗng = đường CŨ (IDENTITY), đi vào khoá phiên/ô ủ chỉ khi khác rỗng.
CU = ""
RAW_VAI = "raw-vai"
SAU16 = "sau16"
#: Công thức ≥ 7 trên nguồn KHÔNG sâu (JPEG/HEIC/…): giải mã TRÙNG BIT đường cũ (`doc` rơi về `imread`), nhưng là
#: một DANH TÍNH phiên riêng — phiên bản 7 dò mặt theo luật «sắp trước, cắt sau» (`landmarks.detect(sap_truoc_cat)`),
#: mà mặt thuộc phiên. Nhờ vậy `bool(che_do) ⟺ công thức ≥ 7` trên MỌI nguồn, và mọi cửa phiên/ô ủ/ống hút (đều đi
#: qua `che_do_giai_ma`) tự tách hai luật mặt mà không thêm đối số nào. Giá: nâng 6 → 7 một ảnh đang mở dựng phiên lạnh.
BAN7 = "ban7"

#: Ngưỡng vai (TUYẾN TÍNH, sau hệ số kéo sáng): 0,7 ≈ mức 216/255 sau gamma. Dưới đây trùng
#: đường cũ; trên đây nén. Chọn bằng đo (do_raw_vaisang.py --vai, 24/09): trên .CR3 mẫu |ΔL*|
#: vùng sáng so với JPEG nhúng của máy 0,78 (0,7) · 2,75 (0,8) · 4,71 (0,9) · 6,67 (bản cũ).
VAI_NGUONG = 0.7

_DUOI_SAU16 = {".tif", ".tiff", ".png"}


def kw(che_do: str) -> dict[str, str]:
    """`{"giai_ma": …}` khi chế độ khác rỗng, `{}` khi rỗng — lời gọi của công thức 1–6 giữ ĐÚNG hình
    cũ (`_load(path, size)`), nên mọi bộ giả/bench vá `_load`/`_load_or_warm`/`Session` theo chữ ký
    cũ vẫn chạy và đường cũ không có một đối số mới nào."""
    return {"giai_ma": che_do} if che_do else {}


def che_do_giai_ma(path: str | Path, params: Any) -> str:
    """
    Chế độ giải mã của (ảnh, công thức) — MỘT cửa cho phiên xem thử, xuất, ô 100 %, ô ủ.
    `params`: `RetouchParams` hoặc dict JSON của app (cùng khoá `pipeline_version`) — hai đường
    phải ra CÙNG chế độ, nếu không lớp phủ landmark dựng một phiên thứ hai cho cùng ảnh.
    """
    from types import SimpleNamespace

    from .params import pipeline_version_of

    if isinstance(params, dict):
        params = SimpleNamespace(pipeline_version=params.get("pipeline_version"))
    if params is None or pipeline_version_of(params) < PV_GIAI_MA_SAU:
        return CU
    from .core import _RAW_ONLY

    duoi = Path(path).suffix.lower()
    if duoi in _RAW_ONLY:
        return RAW_VAI
    if duoi in _DUOI_SAU16:
        return SAU16
    return BAN7


# =================================================================================================
# Đường cong của LibRaw, dựng lại
# =================================================================================================


def _gamma_libraw(pwr: float = 1 / 2.222, ts: float = 4.5) -> tuple[float, ...]:
    """Sáu hệ số `g[]` của `gamma_curve` (LibRaw/dcraw) — cùng phép chia đôi 48 vòng."""
    g = [pwr, ts, 0.0, 0.0, 0.0, 0.0]
    bnd = [0.0, 0.0]
    bnd[1 if g[1] >= 1 else 0] = 1.0
    if g[1] and (g[1] - 1) * (g[0] - 1) <= 0:
        for _ in range(48):
            g[2] = (bnd[0] + bnd[1]) / 2
            if g[0]:
                bnd[1 if ((g[2] / g[1]) ** (-g[0]) - 1) / g[0] - 1 / g[2] > -1 else 0] = g[2]
            else:
                bnd[1 if g[2] / np.exp(1 - 1 / g[2]) < g[1] else 0] = g[2]
        g[3] = g[2] / g[1]
        if g[0]:
            g[4] = g[2] * (1 / g[0] - 1)
    return tuple(g)


_G = _gamma_libraw()


def _ve_gamma(r: np.ndarray) -> np.ndarray:
    """Tuyến tính 0..1 → gamma BT.709 của LibRaw (nhánh `mode=2` của `gamma_curve`)."""
    g0, g1, _g2, g3, g4, _ = _G
    r = np.maximum(r, 0.0)
    return np.where(r < g3, r * g1, np.power(r, g0) * (1 + g4) - g4).astype(np.float32)


def _trang_libraw(lin16: np.ndarray, thr: float = 0.01) -> int:
    """
    `t_white` của LibRaw: với mỗi kênh, đi từ bin 0x1FFF xuống, cộng dồn tới khi vượt `thr` số
    pixel; lấy bin lớn nhất qua các kênh. Biểu đồ 13-bit = giá trị 16-bit dịch phải 3.
    """
    h, w = lin16.shape[:2]
    perc = int(w * h * thr)
    t_white = 0
    for c in range(3):
        # calcHist 8 192 bin đều trên [0, 65 536) = đúng `>> 3`; nhanh hơn bincount trên kênh cách quãng.
        hist = cv2.calcHist([lin16], [c], None, [0x2000], [0, 0x10000]).ravel().astype(np.int64)
        # Vòng C: `for (val = 0x2000, total = 0; --val > 32;) if ((total += hist[val]) > perc) break;`
        # ⇒ val đầu tiên (đi xuống, val > 32) mà tổng dồn từ val tới 0x1FFF vượt perc; không có ⇒ 32.
        don = np.cumsum(hist[::-1])[::-1]              # don[v] = Σ hist[v..0x1FFF]
        vuot = np.nonzero(don[33:] > perc)[0]
        val = int(vuot[-1]) + 33 if vuot.size else 32
        t_white = max(t_white, val)
    return max(t_white, 1)


def ban_cu_tu_tuyen_tinh(lin16: np.ndarray) -> np.ndarray:
    """
    Dựng lại ĐÚNG bản 8-bit hôm nay (`postprocess(output_bps=8)`) từ mảng tuyến tính — đối chứng
    rằng mô hình LibRaw ở đây không lệch (test R2 so trùng bit). Không dùng ở đường sản xuất.
    """
    imax = _trang_libraw(lin16) << 3
    i = np.arange(0x10000, dtype=np.float64)
    r = i / imax
    curve = np.where(r < 1, 0x10000 * np.where(r < _G[3], r * _G[1],
                                               np.power(r, _G[0]) * (1 + _G[4]) - _G[4]), 0xFFFF)
    curve = np.minimum(np.floor(curve), 0xFFFF).astype(np.uint16)   # C ép `(ushort)` = cắt
    return (curve[lin16] >> 8).astype(np.uint8)


def _nen_vai(r: np.ndarray, M: float, t: float = VAI_NGUONG) -> np.ndarray:
    """
    Nén vai sáng giữ sắc độ: m = max kênh; m ≤ t giữ nguyên; m > t ⇒ Reinhard mở rộng đưa [t, M]
    về [t, 1] (liên tục C¹ tại t, M ↦ 1). Ba kênh nhân cùng m'/m.
    """
    if M <= 1.0:
        return np.minimum(r, 1.0)
    m = r.max(axis=2)
    x = np.maximum(m - t, 0.0) / (1 - t)
    wv = (M - t) / (1 - t)
    mn = t + (1 - t) * x * (1 + x / (wv * wv)) / (1 + x)
    he_so = np.where(m > t, mn / np.maximum(m, 1e-12), 1.0).astype(np.float32)
    return np.minimum(r * he_so[..., None], 1.0)


def _ra_float(g: np.ndarray) -> np.ndarray:
    """Gamma 0..1 → float của khung. Bản cũ là `floor(256·g)/255` (curve>>8 rồi /255), trung bình
    (256·g − ½)/255 — nên tông giữa bản mới TRÙNG TRUNG BÌNH bản cũ chứ không sáng hơn nửa mức.
    Cắt [0, 1] giữ bất biến 6."""
    return np.clip((g * 256.0 - 0.5) / 255.0, 0.0, 1.0).astype(np.float32)


def raw_vai(du_lieu: bytes | bytearray, nguong: float | None = None, half_size: bool = False) -> np.ndarray:
    """
    RAW → float32 BGR 0..1: bản cũ ở tông giữa, vai sáng nén thay vì cắt. Hỏng ⇒ ném.

    NHANH: đa số pixel (kênh lớn nhất ≤ ngưỡng vai) đi một bảng tra 65 536 ô trên CHÍNH số 16-bit
    tuyến tính (gom dải qua `pmap`); chỉ phần vai (vài %) tính float riêng.

    `half_size=True` = khổ 1/2 của LibRaw (gộp ô Bayer 2×2, không demosaic) — chỉ cho ô dải phim
    (`raw_vai_nho`), cùng cách `core._imread_raw` giảm khổ cho `/thumb`. Mô hình LibRaw ở đây trùng
    bit cả ở khổ nửa (test_raw_vaisang.py, phép V2).
    """
    import rawpy

    from .core import pmap

    t = VAI_NGUONG if nguong is None else float(nguong)
    with rawpy.imread(io.BytesIO(bytes(du_lieu))) as raw:
        lin16 = raw.postprocess(use_camera_wb=True, no_auto_bright=True, output_bps=16,
                                gamma=(1, 1), half_size=half_size)
    imax = float(_trang_libraw(lin16) << 3)
    M = 65535.0 / imax                       # trần cảm biến (sau WB) theo thang «1 = trắng cũ»
    lut = _ra_float(_ve_gamma(np.minimum(np.arange(0x10000, dtype=np.float64) / imax, 1.0)))
    tran_vai = np.uint16(min(65535, int(t * imax)))
    k = np.float32(1.0 / imax)

    # RGB → BGR ngay trong phép tra (chỉ số đảo kênh), KHÔNG chép một bản uint16 thứ hai: đo RSS
    # đỉnh `_load` khổ đủ .CR3 24 MP, bản có `cvtColor` + `to_float` chép lại là +1 541 MB so với
    # +1 017 MB của đường cũ.
    def _dai(a: np.ndarray) -> np.ndarray:
        bgr = a[..., ::-1]
        ra = lut[bgr]
        if M > 1.0:
            m = np.maximum(np.maximum(a[..., 0], a[..., 1]), a[..., 2])
            chon = m > tran_vai
            if chon.any():
                r = bgr[chon].astype(np.float32) * k                            # N×3
                ra[chon] = _ra_float(_ve_gamma(_nen_vai(r[None], M, t)[0]))
        return ra

    return pmap(_dai, lin16)


def raw_vai_nho(path: str | Path) -> np.ndarray | None:
    """
    Ô dải phim (`/thumb`) của RAW công thức ≥ 7: CÙNG đường `raw_vai` với phiên (vai sáng nén, không
    cháy), giải ở khổ nửa rồi uint8 — người gọi thu tiếp về khổ ô. Hỏng ⇒ None như `core.imread`.
    """
    from .core import doc_file_co_bien, to_u8

    du = doc_file_co_bien(Path(path))
    if not du:
        return None
    try:
        return to_u8(raw_vai(du, half_size=True))
    except Exception:                                          # noqa: BLE001
        return None


def sau16(p: Path, du_lieu: bytes | bytearray) -> np.ndarray | None:
    """TIFF/PNG: 16-bit ⇒ float32 0..1 (÷ 65 535); 8-bit hoặc 16-bit mang ICC khác sRGB ⇒ None
    (người gọi đi đường cũ `core.imread`)."""
    from .core import _icc_bytes, _icc_transform

    img = cv2.imdecode(np.frombuffer(du_lieu, dtype=np.uint8), cv2.IMREAD_ANYDEPTH | cv2.IMREAD_COLOR)
    if img is None or img.dtype != np.uint16 or img.ndim != 3:
        return None
    icc = _icc_bytes(p, du_lieu)
    if icc and _icc_transform(icc) is not None:
        return None
    return img.astype(np.float32) * np.float32(1.0 / 65535.0)


def doc(path: str | Path, che_do: str) -> np.ndarray | None:
    """
    Cửa đọc của `pipeline._load` khi `che_do` khác rỗng. Trả float32 (đường sâu) hoặc uint8 (rơi
    về đường cũ) — `core.to_float` nhận cả hai. Mọi lần chạm đĩa qua `doc_file_co_bien` như
    `core.imread` (ổ chết ⇒ `NguonKhongPhanHoi`).
    """
    from .core import doc_file_co_bien, imread

    p = Path(path)
    if che_do == RAW_VAI:
        du = doc_file_co_bien(p)
        if not du:
            return None
        try:
            return raw_vai(du)
        except Exception:                                      # noqa: BLE001
            return None                                         # như `_imread_raw`: một kiểu thất bại
    if che_do == SAU16:
        du = doc_file_co_bien(p)
        if not du:
            return None
        f = sau16(p, du)
        if f is not None:
            return f
    return imread(p, cv2.IMREAD_COLOR)
