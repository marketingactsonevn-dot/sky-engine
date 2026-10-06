"""
HỒ SƠ ICC ĐÍCH — XEM THỬ IN (soft-proof), ĐÁNH DẤU NGOÀI GAMUT, CHUYỂN TRANG ALBUM (HM-RT-35).

HAI CỬA, HAI HỒ SƠ RIÊNG (W06, 24/09): `xem_thu_file` (route `POST /icc/proof`) chỉ MÔ PHỎNG trên màn —
nó đọc khung xem thử đã render của công thức, không ghi gì vào công thức, và đường xuất không bao giờ đi qua
nó. Hồ sơ ĐÍCH của file in là tham số riêng của `albumpdf.build_pdf` (hộp Xuất album) — chọn hồ sơ để xem
thử không đổi hồ sơ xuất, và ngược lại.

Tham khảo cơ chế RawTherapee (GPL-3) `rtengine/improcfun.cc` (`updateColorProfiles`: dựng biến đổi
xem thử qua hồ sơ máy in, cờ soft-proof + kiểm gamut) và `rtgui/editorpanel.cc` (hai nút soft proof /
gamut). Viết lại theo cách SKY bằng Pillow ImageCms (LittleCMS đã có trong engine) — không chép mã.

=================================================================================================
MỘT BIẾN ĐỔI XUÔI CHO CẢ XEM THỬ LẪN FILE IN — «xem thử = xuất»
=================================================================================================
Ảnh engine luôn là sRGB (cửa `_ve_srgb` của `core.imread`). Mọi thứ ở đây bắt đầu từ MỘT biến đổi
xuôi `sRGB → hồ sơ đích` (ý đồ + bù điểm đen người dùng chọn):
  · XUẤT PDF  = chỉ bước xuôi (`chuyen`) — pixel ghi vào PDF là số CMYK/RGB/xám của nhà in.
  · XEM THỬ   = bước xuôi RỒI bước ngược `đích → sRGB` (so màu tương đối + bù điểm đen — cùng mặc định
                «không mô phỏng mực đen» của các app in quen thuộc) để màn hình vẽ được thứ giấy in ra.
Hai đường dùng CHUNG một đối tượng biến đổi xuôi trong bộ nhớ đệm, nên xem thử không thể lệch file in
vì một tham số chép tay ở hai nơi.

=================================================================================================
NGOÀI GAMUT = ĐI MỘT VÒNG MÀ KHÔNG VỀ ĐƯỢC CHỖ CŨ
=================================================================================================
LittleCMS có cờ kiểm gamut nhưng Pillow không mở hàm đặt «mã báo động», và màu báo động mặc định là
một màu xám thật — không phân biệt được với pixel xám thật. Nên mặt nạ ở đây tự tính: đi một vòng
sRGB → đích → sRGB bằng so màu TƯƠNG ĐỐI KHÔNG bù điểm đen (kiểm gamut không phụ thuộc ý đồ người
chọn), đo ΔE76 trong Lab giữa ảnh gốc và ảnh về; lệch quá `NGUONG_DE` là màu giấy không in được.
`NGUONG_DE = 5` ngang ngưỡng sai số mà bộ kiểm gamut của LittleCMS tự dùng; vòng 8-bit qua CMYK của
màu TRONG gamut lệch ~1 ΔE (đo trong `tests/test_album_icc.py`), nên 5 chừa đủ khoảng cho sai số
lượng tử mà không nuốt màu váy bão hoà thật sự ra ngoài.

=================================================================================================
ĐIỀU KHÔNG LÀM
=================================================================================================
Không mô phỏng màu giấy (trắng giấy = trắng màn) — nhãn giao diện nói «mô phỏng». Không tự tải
hồ sơ nào: người dùng chọn file `.icc/.icm` nhà in gửi; không có file thật thì tính năng im lặng.
"""
from __future__ import annotations

import hashlib
import io
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

__all__ = [
    "IccDichError", "HoSoDich", "doc_ho_so", "chuyen", "mo_phong", "ti_le_ngoai", "xem_thu_file",
    "NGUONG_DE", "Y_DO",
]


class IccDichError(ValueError):
    """Lỗi ĐỌC ĐƯỢC cho người dùng — service trả 400 kèm nguyên văn câu này."""


#: Trần cỡ file hồ sơ. Hồ sơ máy in CMYK thật (FOGRA/GRACoL) 0,5–3 MB; 16 MB là gấp năm cái lớn nhất
#: — quá đó gần như chắc chắn là chọn nhầm file, và đọc nó vào RAM là việc vô ích.
TRAN_BYTE = 16 * 1024 * 1024

#: Ngưỡng ΔE76 của mặt nạ ngoài gamut. Xem khối 2 ở đầu file.
NGUONG_DE = 5.0

#: Hai ý đồ được mở cho người dùng. «Bão hoà» và «tuyệt đối» không mở: một cái làm sai màu da, một cái
#: in cả màu giấy của màn hình lên giấy — cả hai đều không phải thứ album cưới cần.
Y_DO = ("perceptual", "relative")

#: Hệ màu ICC → mode Pillow của ảnh ĐÍCH. Hệ khác (Lab, XYZ, nhiều kênh…) không phải đích in.
_MODE = {"RGB": "RGB", "CMYK": "CMYK", "GRAY": "L"}

#: Lớp thiết bị không làm đích được: device link, abstract, named color.
_LOP_CAM = {"link", "abst", "nmcl"}


@dataclass(frozen=True)
class HoSoDich:
    path: str
    ten: str
    #: "RGB" · "CMYK" · "GRAY" — số kênh của pixel sẽ ghi vào PDF.
    kenh: str
    #: Lớp thiết bị ICC ("prtr" máy in, "mntr" màn…) — để hiện, VÀ (25/09) `albumpdf` rẽ nhánh theo nó: chỉ
    #: "prtr" thành `/OutputIntents` GTS_PDFX trong PDF (`pdf_icc.py`); lớp khác chỉ gắn `/ICCBased` vào ảnh.
    lop: str
    du_lieu: bytes

    @property
    def khoa(self) -> bytes:
        return hashlib.md5(self.du_lieu).digest()

    def json(self) -> dict[str, Any]:
        return {"path": self.path, "ten": self.ten, "kenh": self.kenh, "lop": self.lop,
                "bytes": len(self.du_lieu)}


def doc_ho_so(duong: str) -> HoSoDich:
    """Đọc + kiểm một file hồ sơ đích. Hỏng thì `IccDichError` nói rõ vì sao, KHÔNG đoán hộ."""
    from PIL import ImageCms

    s = str(duong or "").strip()
    if not s:
        raise IccDichError("thiếu đường dẫn hồ sơ ICC")
    p = Path(s).expanduser()
    if not p.is_absolute():
        raise IccDichError(f"hồ sơ ICC phải là đường dẫn tuyệt đối: {s}")
    if not p.is_file():
        raise IccDichError(f"không có file hồ sơ ICC: {p}")
    try:
        co = p.stat().st_size
    except OSError as exc:
        raise IccDichError(f"không đọc được hồ sơ ICC: {p} ({exc})") from exc
    if co > TRAN_BYTE:
        raise IccDichError(f"file {co // 1024 // 1024} MB — quá lớn để là một hồ sơ ICC")
    du_lieu = p.read_bytes()
    try:
        prof = ImageCms.getOpenProfile(io.BytesIO(du_lieu))
    except Exception as exc:                                   # noqa: BLE001
        raise IccDichError(f"file không phải hồ sơ ICC: {p.name}") from exc
    he = str(prof.profile.xcolor_space or "").strip().upper()
    lop = str(prof.profile.device_class or "").strip()
    if he not in _MODE:
        raise IccDichError(f"hồ sơ «{p.name}» dùng hệ màu {he or '?'} — không phải hồ sơ in RGB/CMYK/xám")
    if lop in _LOP_CAM:
        raise IccDichError(f"hồ sơ «{p.name}» là loại «{lop}» — không dùng làm đích in được")
    ten = (ImageCms.getProfileDescription(prof) or "").strip() or p.stem
    return HoSoDich(path=str(p), ten=ten, kenh=he, lop=lop, du_lieu=du_lieu)


# ── biến đổi, dựng một lần mỗi (hồ sơ, ý đồ, bù đen) ──────────────────────────────────────────────

_TF: dict[tuple, Any] = {}
_TF_LOCK = threading.Lock()


def _y_do(ten: str):
    from PIL import ImageCms

    if ten not in Y_DO:
        raise IccDichError(f"ý đồ «{ten}» lạ — chỉ nhận {', '.join(Y_DO)}")
    return (ImageCms.Intent.PERCEPTUAL if ten == "perceptual"
            else ImageCms.Intent.RELATIVE_COLORIMETRIC)


def _bien_doi(ho_so: HoSoDich, chieu: str, y_do: str, bpc: bool):
    """`chieu` = "xuoi" (sRGB → đích) hoặc "nguoc" (đích → sRGB). Đệm theo md5 hồ sơ như `_icc_transform`."""
    from PIL import ImageCms

    khoa = (ho_so.khoa, chieu, y_do, bool(bpc))
    with _TF_LOCK:
        tf = _TF.get(khoa)
    if tf is not None:
        return tf
    srgb = ImageCms.createProfile("sRGB")
    dich = ImageCms.getOpenProfile(io.BytesIO(ho_so.du_lieu))
    mode = _MODE[ho_so.kenh]
    co = ImageCms.Flags.BLACKPOINTCOMPENSATION if bpc else ImageCms.Flags.NONE
    if chieu == "xuoi":
        tf = ImageCms.buildTransform(srgb, dich, "RGB", mode, renderingIntent=_y_do(y_do), flags=co)
    else:
        tf = ImageCms.buildTransform(dich, srgb, mode, "RGB", renderingIntent=_y_do(y_do), flags=co)
    with _TF_LOCK:
        if len(_TF) >= 16:
            _TF.clear()
        _TF[khoa] = tf
    return tf


def _ap(tf, a: np.ndarray, mode_vao: str) -> np.ndarray:
    """Áp biến đổi theo dải qua `core.pmap` — cùng cách `_ap_icc_rgb` (ImageCms nhả GIL)."""
    from PIL import Image, ImageCms

    from .core import pmap

    def dai(x: np.ndarray) -> np.ndarray:
        # `frombytes` chứ không `fromarray(x, mode)`: tham số mode của `fromarray` đã bị Pillow 11.3
        # khai «sắp bỏ», và không có nó thì mảng 4 kênh bị hiểu là RGBA chứ không phải CMYK.
        vao = Image.frombytes(mode_vao, (x.shape[1], x.shape[0]), np.ascontiguousarray(x).tobytes())
        ra = np.asarray(ImageCms.applyTransform(vao, tf))
        return ra if ra.ndim == 3 else ra[..., None]

    ra = pmap(dai, np.ascontiguousarray(a))
    return ra[..., 0] if ra.shape[-1] == 1 else ra


def chuyen(rgb: np.ndarray, ho_so: HoSoDich, y_do: str = "relative", bpc: bool = True) -> np.ndarray:
    """sRGB uint8 HxWx3 → pixel ĐÍCH uint8 (HxWx4 CMYK · HxWx3 RGB · HxW xám). Chính thứ ghi vào PDF."""
    return _ap(_bien_doi(ho_so, "xuoi", y_do, bpc), rgb, "RGB")


def _ve_srgb(dich: np.ndarray, ho_so: HoSoDich) -> np.ndarray:
    mode = _MODE[ho_so.kenh]
    return _ap(_bien_doi(ho_so, "nguoc", "relative", True), dich, mode)


_v = np.arange(256, dtype=np.float32) / 255.0
_TUYEN_TINH = np.where(_v <= 0.04045, _v / 12.92, ((_v + 0.055) / 1.055) ** 2.4).astype(np.float32)
del _v


def _lab(rgb: np.ndarray) -> np.ndarray:
    """sRGB uint8 → CIELab (D65) float32. Công thức chuẩn IEC 61966-2-1 + CIE 1976."""
    c = _TUYEN_TINH[rgb]                      # bảng 256 ô thay cho lũy thừa trên từng pixel
    m = np.array([[0.4124564, 0.3575761, 0.1804375],
                  [0.2126729, 0.7151522, 0.0721750],
                  [0.0193339, 0.1191920, 0.9503041]], np.float32)
    xyz = c @ m.T / np.array([0.95047, 1.0, 1.08883], np.float32)
    f = np.where(xyz > 216 / 24389, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]),
                     200 * (f[..., 1] - f[..., 2])], axis=-1)


def ngoai_gamut(rgb: np.ndarray, ho_so: HoSoDich) -> np.ndarray:
    """Mặt nạ bool HxW: màu sRGB nào giấy/máy in của hồ sơ này KHÔNG in được. Xem khối 2."""
    xuoi = _ap(_bien_doi(ho_so, "xuoi", "relative", False), rgb, "RGB")
    ve = _ap(_bien_doi(ho_so, "nguoc", "relative", False), xuoi, _MODE[ho_so.kenh])
    d = _lab(rgb) - _lab(ve)
    return np.sqrt((d * d).sum(axis=-1)) > NGUONG_DE


def mo_phong(rgb: np.ndarray, ho_so: HoSoDich, y_do: str = "relative",
             bpc: bool = True) -> tuple[np.ndarray, np.ndarray]:
    """(ảnh xem thử sRGB uint8 HxWx3, mặt nạ ngoài gamut bool HxW). Bước xuôi CHUNG với `chuyen`."""
    if rgb.dtype != np.uint8 or rgb.ndim != 3 or rgb.shape[2] != 3:
        raise IccDichError("ảnh xem thử phải là sRGB 8-bit ba kênh")
    return _ve_srgb(chuyen(rgb, ho_so, y_do, bpc), ho_so), ngoai_gamut(rgb, ho_so)


def ti_le_ngoai(mat: np.ndarray) -> float:
    return float(mat.mean()) if mat.size else 0.0


#: Màu phủ vùng ngoài gamut (RGBA) — hồng sen: không trùng tông da/váy/trời, đọc được trên cả sáng lẫn tối.
MAU_NGOAI = (255, 0, 200, 190)


def xem_thu_file(path: str, params: dict | None, max_size: int, ho_so_path: str,
                 y_do: str = "relative", bpc: bool = True) -> dict[str, Any]:
    """
    `POST /icc/proof` — ẢNH XEM THỬ IN của khung xem thử hiện tại + mặt nạ ngoài gamut, cùng hộp hình học với
    ảnh «Sau» (khổ đã render, đã cắt). CHỈ ĐỌC: công thức `params` đi vào `Session.render` y như `/preview`
    (`khong_dem=True` — không đè ô đệm khung After), không trường nào được thêm; bản xuất không đi qua đây.
    """
    import base64

    import cv2

    from . import giai_ma_sau, pipeline
    from .params import RetouchParams

    ho_so = doc_ho_so(ho_so_path)
    _y_do(y_do)                                    # ý đồ lạ ⇒ IccDichError trước khi render
    p = RetouchParams.from_dict(params) if params else RetouchParams()
    # Phiên CỦA công thức — cùng cửa `che_do_giai_ma` với `/preview` (bản 7: RAW giải mã sâu), không thì xem thử in
    # dựng trên tấm nền của bản khác.
    s = pipeline.session_for(path, max_size, **giai_ma_sau.kw(giai_ma_sau.che_do_giai_ma(path, p)))
    try:
        khung = s.render(p, khong_dem=True)
    finally:
        s.unpin()
    bgr = np.asarray(khung)[..., :3]
    rgb = np.ascontiguousarray(np.clip(bgr[..., ::-1] * 255.0 + 0.5, 0, 255).astype(np.uint8))
    xem, ngoai = mo_phong(rgb, ho_so, y_do, bpc)
    ok, jpg = cv2.imencode(".jpg", np.ascontiguousarray(xem[..., ::-1]), [cv2.IMWRITE_JPEG_QUALITY, 92])
    rgba = np.zeros(ngoai.shape + (4,), np.uint8)
    rgba[ngoai] = MAU_NGOAI
    ok2, png = cv2.imencode(".png", cv2.cvtColor(rgba, cv2.COLOR_RGBA2BGRA), [cv2.IMWRITE_PNG_COMPRESSION, 4])
    if not (ok and ok2):
        raise RuntimeError("không mã hoá được ảnh xem thử in")
    return {"w": int(rgb.shape[1]), "h": int(rgb.shape[0]),
            "jpg": base64.b64encode(jpg.tobytes()).decode("ascii"),
            "gamutPng": base64.b64encode(png.tobytes()).decode("ascii"),
            "tiLeNgoai": round(ti_le_ngoai(ngoai), 5),
            "hoSo": ho_so.json(), "yDo": y_do, "bpc": bool(bpc),
            "coordinate_space": "normalized_0_1_of_rendered_image"}
