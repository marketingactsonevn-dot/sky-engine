"""
Quy ước dùng chung cho toàn engine, và vài phép lọc mà mọi module đều cần.

=================================================================================================
BA QUY ƯỚC BẤT DI BẤT DỊCH — vi phạm một cái là hỏng cả pipeline
=================================================================================================

1. ẢNH LÀ float32, BGR, THANG 0..1.
   Không phải uint8. Không phải RGB. Tách tần số làm ở uint8 sẽ cắt cụt phần âm của lớp
   high-frequency (nó dao động quanh 0), và đó chính là thứ giữ lỗ chân lông.

2. MỌI BÁN KÍNH VÀ NGƯỠNG TÍNH THEO IPD, KHÔNG THEO PIXEL.
   IPD = khoảng cách hai đồng tử. Người dùng duyệt ảnh trên proxy 1600px rồi xuất ở 5464px;
   nếu một tham số nào đó là "8 pixel" thì ảnh xuất ra sẽ KHÁC ảnh họ vừa duyệt. Đó là lỗi
   nặng nhất một app retouch có thể mắc. Dùng `px(ipd, k)` để đổi.

3. KHÔNG MODULE NÀO ĐƯỢC SỬA ẢNH ĐẦU VÀO TẠI CHỖ.
   Mỗi phép trả về một mảng mới. Pipeline cần giữ bản gốc để blend `master_amount` ở cuối.

=================================================================================================
KHÔNG GIAN MÀU
=================================================================================================
Tách tần số làm ở KHÔNG GIAN GAMMA (sRGB), không phải linear — đây là lựa chọn có chủ ý, không
phải cẩu thả. Dân retouch làm frequency separation trong Photoshop trên dữ liệu gamma-encoded,
và toàn bộ trực giác về "bán kính bao nhiêu thì vừa" của họ gắn với không gian đó. Làm ở linear
thì lớp low-frequency hành xử khác hẳn quanh vùng sáng, và kết quả không khớp với thứ họ mong đợi.

Ngược lại, TONE VÀ MÀU (exposure, contrast, white balance) PHẢI làm ở linear, nếu không sẽ ra
màu sai khi kéo mạnh. Xem `linear()` / `gamma()`.
"""

from __future__ import annotations

import hashlib
import os
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import numpy as np

from .ghi_ben import chot_file_ben   # HM-KT-23: ép ruột → đổi tên → ép thư mục

# =================================================================================================
# ĐỌC / GHI ẢNH — BẮT BUỘC DÙNG HAI HÀM NÀY, KHÔNG DÙNG cv2.imread / cv2.imwrite
# =================================================================================================
# `cv2.imread` và `cv2.imwrite` gọi `fopen` của C. Trên Windows, `fopen` dùng ANSI codepage của hệ
# thống chứ không phải UTF-8 — nên mọi đường dẫn có ký tự ngoài bảng mã đó sẽ HỎNG. Và hỏng IM
# LẶNG: `imread` trả về None thay vì ném lỗi, `imwrite` trả về False.
#
# Đây không phải rủi ro lý thuyết cho dự án này: thư mục của người dùng tên "Demo" / "Ảnh Raw demo",
# "App chỉnh ảnh". Trên macOS chạy tốt (fopen ở đó dùng UTF-8), nên lỗi sẽ chỉ lộ ra khi chuyển
# sang Windows, và lúc đó nó sẽ trông như "app không mở được ảnh" chứ không chỉ vào nguyên nhân.
#
# Cách vòng: numpy đọc/ghi file bằng API Unicode của Python, rồi để OpenCV giải mã từ bộ nhớ.


#: Đuôi mà OpenCV KHÔNG giải mã được, phải đi đường Pillow. Ảnh iPhone mặc định là HEIC.
_PILLOW_ONLY = {".heic", ".heif"}

#: Đuôi RAW — đi qua LibRaw (`rawpy`), KHÔNG qua OpenCV và cũng không qua Pillow.
#:
#: ĐÚNG BỐN ĐUÔI, VÀ ĐÓ LÀ CHỦ Ý (12/09, mũi R3a). Bảy đuôi RAW từng bị gỡ 30/08 vì venv
#: không có rawpy; nay rawpy 0.27.1 (LibRaw 0.22.1, bánh xe arm64 2,1 MB → 5,5 MB cài) đã
#: vào venv và bốn đuôi dưới đây đã GIẢI MÃ THẬT trên máy này, mỗi cái bằng một file máy ảnh
#: thật, không phải bằng một danh sách hỗ trợ chép từ tài liệu:
#:
#:     .cr3  Canon EOS M50 24,2 MP   6024×4020  619 ms  (đường của Boss: R5m2 chụp .CR3)
#:     .arw  Sony  ILCE-7M3 24,2 MP  6024×4024  546 ms
#:     .nef  Nikon D3S     12,2 MP   4284×2844  370 ms
#:     .cr2  Canon 40D sRAW 2,5 MP   1944×1296   63 ms
#:
#: `.raf` (Fuji) · `.dng` · `.orf` (Olympus) CHƯA có ở đây và không được thêm vào bằng niềm
#: tin: LibRaw khai là đọc được cả ba, nhưng trên máy này chưa ai chạy qua một file thật nào
#: của chúng. Luật của `pick.ts` là «chỉ liệt kê thứ engine THẬT SỰ mở được» — cho người dùng
#: chọn một định dạng rồi báo «không đọc được ảnh» tệ hơn là không nhận nó. Muốn thêm: kiếm
#: một file thật, chạy `app/scripts/retouch/do-raw-giai-ma.py`, rồi thêm vào CẢ BA nơi
#: (`_RAW_ONLY` ở đây · `Handler.IMAGE_EXT` · `EXTENSIONS` của `pick.ts`).
_RAW_ONLY = {".cr2", ".cr3", ".nef", ".arw"}


def _imread_raw(p: Path, flags: int, du_lieu: bytes | bytearray) -> np.ndarray | None:
    """
    Giải mã một file RAW bằng LibRaw rồi trả về đúng dạng OpenCV mong đợi (uint8 BGR).

    VÌ SAO KHÔNG LẤY ẢNH JPEG NHÚNG. Mọi file RAW đều mang sẵn một bản JPEG cỡ gần đủ của
    máy ảnh, và nó rẻ hơn hẳn (đo trên bốn file mẫu: 4,7 · 8,7 · 19 · 35 ms so với 63 · 546 ·
    370 · 619 ms của demosaic đủ). Nhưng bản ấy ĐÃ đi qua picture style của máy — tương phản,
    bão hoà, làm nét của Canon/Sony — nên dải phim sẽ hiện một màu còn khung xem hiện một màu
    khác. «Có mấy vật cùng mang sự thật này?» — lấy JPEG nhúng là dựng vật thứ hai. Một đường
    giải mã, một màu, ở mọi khổ.

    THU NHỎ THÌ DÙNG `half_size` CỦA LIBRAW, không demosaic đủ rồi mới thu. `/thumb` xin
    `IMREAD_REDUCED_COLOR_8`; nếu bỏ qua cờ ấy thì mỗi ô 56 px của dải phim phải trả giá một
    lượt demosaic đủ. Đo trên máy này (M5 Max, lấy lần nhanh nhất trong 3):

        .cr3 24,2 MP   đủ 619 ms  →  half_size 187 ms   (×3,3)
        .arw 24,2 MP   đủ 546 ms  →  half_size 119 ms   (×4,6)
        .nef 12,2 MP   đủ 370 ms  →  half_size 130 ms   (×2,8)

    `half_size` chỉ cho ĐÚNG 1/2 (nó gộp mỗi ô Bayer 2×2 thành một pixel, không nội suy), nên
    1/4 và 1/8 còn phải `INTER_AREA` một lần nữa — vẫn lãi, vì lượt resize chạy trên 1/4 số
    pixel. Ảnh sRAW (.CR2 của 40D) LibRaw đã nội suy sẵn nên `half_size` không thu nhỏ được:
    nhánh resize phía dưới đo theo kích thước THẬT trả về chứ không tin vào cờ.

    MÀU: `output_color=sRGB` là mặc định của rawpy, và `use_camera_wb=True` là cân bằng trắng
    máy ảnh đã ghi trong file. Bỏ `use_camera_wb` thì LibRaw dùng hệ số nhân 1:1:1 và ảnh ra
    ngả lục thấy rõ — đó không phải «trung tính», đó là sai. Ảnh ra đã ở sRGB nên KHÔNG đi qua
    `_ve_srgb`: không có hồ sơ ICC nào để chuyển, và chạy qua đó là một phép đổi hệ màu thừa.

    Hỏng/thiếu/không phải RAW thật → None, đúng hợp đồng của `cv2.imdecode`, để mọi nơi gọi
    chỉ phải xử lý MỘT kiểu thất bại. (Một file JPEG bị đổi tên thành `.CR3` rơi vào đây.)
    """
    try:
        import io

        import rawpy

        n_giam = _he_so_giam(flags)
        with rawpy.imread(io.BytesIO(bytes(du_lieu))) as raw:
            du_w = int(raw.sizes.width)       # khổ ĐỦ mà LibRaw sẽ trả nếu không `half_size`
            rgb = raw.postprocess(use_camera_wb=True, output_bps=8, half_size=n_giam > 1)
        if n_giam > 1:
            h, w = rgb.shape[:2]
            # Mục tiêu là 1/n của khổ ĐỦ — đo theo `sizes.width` chứ không theo cờ `half_size`:
            # ảnh sRAW đã nội suy sẵn nên cờ ấy không thu nhỏ được gì, và tin vào cờ là trả về
            # một ô dải phim to gấp đôi mọi ô khác.
            muon_w = max(1, round(du_w / n_giam))
            if muon_w < w:
                k = muon_w / w
                rgb = cv2.resize(rgb, (muon_w, max(1, round(h * k))), interpolation=cv2.INTER_AREA)
        bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
        if flags == cv2.IMREAD_GRAYSCALE or (n_giam > 1 and flags == getattr(
                cv2, f"IMREAD_REDUCED_GRAYSCALE_{n_giam}", -99)):
            return cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        return bgr
    except Exception:                                          # noqa: BLE001
        # Thiếu rawpy (venv chưa cài / bản cài thiếu gói), file rách, hoặc không phải RAW.
        return None


def _imread_pillow(p: Path, flags: int, du_lieu: bytes | bytearray | None = None) -> np.ndarray | None:
    """
    Đọc bằng Pillow + pillow-heif, rồi trả về đúng dạng OpenCV mong đợi.

    HAI CHỖ PHẢI CẨN THẬN, VÀ CHÚNG NGƯỢC NHAU:

    1. XOAY THEO EXIF. `cv2.imdecode` TỰ áp thẻ orientation; Pillow thì KHÔNG. Nên đường này
       phải gọi `exif_transpose` một cách tường minh, nếu không ảnh iPhone chụp dọc sẽ nằm
       ngang. Đây đúng là mặt trái của cái bẫy repo từng sập: hồi đó là xoay HAI lần vì tưởng
       OpenCV không xoay; giờ là KHÔNG xoay lần nào vì tưởng Pillow có xoay.

    2. THỨ TỰ KÊNH. Pillow trả RGB, cả engine chạy BGR.

    3. CỜ GIẢM KHỔ (EN-05, 22/08). `cv2.imdecode` hiểu `IMREAD_REDUCED_COLOR_2/4/8` (giải mã
       thẳng ở 1/n); đường này trước đây BỎ QUA cờ nên `/thumb` của HEIC giải mã đủ 45 MP,
       rồi còn chuyển ICC (Display-P3 của iPhone) trên đủ 45 MP — đo 322/507 ms (không/có
       ICC) cho một ô 160 px, JPG cùng nội dung 80 ms. libheif không giải mã được một phần
       (HEVC), nên: (a) file có THUMBNAIL NHÚNG (iPhone luôn ghi ~320 px) và đủ lớn cho
       1/n là đường lý tưởng nhưng pillow_heif 1.x không còn API giải mã nó (xem
       `_heic_thu_nho`); (b) nên giải mã đủ rồi `reduce(n)` (trung bình hộp n×n, cùng tinh
       thần IMREAD_REDUCED) NGAY sau giải mã, TRƯỚC xoay EXIF và TRƯỚC ICC — hai phép đó
       chỉ còn chạy trên 1/n² pixel.
       Cờ đọc đủ (`IMREAD_COLOR`) không đổi một bit: đường xuất/preview không đi qua nhánh này.
    """
    try:
        import pillow_heif
        from PIL import Image, ImageOps

        pillow_heif.register_heif_opener()
        n_giam = _he_so_giam(flags)
        # `du_lieu` là bytes ĐÃ ĐỌC QUA CỬA CHẶN-CÓ-BIÊN của `imread` (mũi RB §6B) — mở lại
        # file bằng path ở đây là thêm một cú chạm đĩa KHÔNG có biên trên đúng cái ổ có thể
        # đang treo. Pillow đọc từ BytesIO ra đúng từng byte như đọc từ file cùng nội dung.
        import io as _io
        nguon = _io.BytesIO(du_lieu) if du_lieu is not None else str(p)
        with Image.open(nguon) as im:
            if n_giam > 1:
                im = _heic_thu_nho(im, n_giam)
            im = ImageOps.exif_transpose(im)          # xem ghi chú 1
            if flags == cv2.IMREAD_GRAYSCALE or (n_giam > 1 and flags == getattr(
                    cv2, f"IMREAD_REDUCED_GRAYSCALE_{n_giam}", -99)):
                return np.asarray(im.convert("L"))
            pim = im.convert("RGB")
            # Ảnh HEIC của iPhone mặc định là Display-P3 — `convert("RGB")` chỉ đổi cách xếp
            # kênh, KHÔNG đổi hệ màu, nên thiếu bước này thì ảnh iPhone xuất ra cháy màu bão
            # hoà y như ảnh Adobe RGB bên nhánh cv2. Cùng một cửa `_icc_transform` với nhánh đó.
            icc = im.info.get("icc_profile")
            rgb = np.asarray(pim)
            if icc:
                tf = _icc_transform(icc)
                if tf is not None:
                    rgb = _ap_icc_rgb(rgb, tf)
        return cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)   # xem ghi chú 2
    except Exception:
        # Thiếu pillow-heif, hoặc file hỏng. Trả None đúng như `cv2.imdecode` vẫn làm, để mọi
        # nơi gọi chỉ phải xử lý MỘT kiểu thất bại.
        return None


def _he_so_giam(flags: int) -> int:
    """Hệ số 1/n mà cờ `IMREAD_REDUCED_*_n` của OpenCV yêu cầu; cờ khác → 1 (đọc đủ)."""
    for n in (2, 4, 8):
        if flags in (getattr(cv2, f"IMREAD_REDUCED_COLOR_{n}", -99),
                     getattr(cv2, f"IMREAD_REDUCED_GRAYSCALE_{n}", -99)):
            return n
    return 1


def _heic_thu_nho(im, n: int):
    """
    Ảnh Pillow đã thu 1/n cho đường HEIC (xem ghi chú 3 của `_imread_pillow`).

    Thumbnail NHÚNG (iPhone ghi ~320 px) là đường rẻ nhất nhưng pillow_heif ≥ 1.0 đã bỏ API
    giải mã nó — `info["thumbnails"]` chỉ còn là danh sách KÍCH THƯỚC (int), không có pixel.
    Nên chỉ còn một đường: giải mã đủ rồi `reduce(n)` (trung bình hộp n×n) — vẫn lãi vì
    xoay EXIF + ICC phía sau chạy trên 1/n² pixel (đo 22/08: HEIC Display-P3 45 MP, thumb
    507 → 315 ms; không ICC 322 → 318 ms vì libde265 là phần cứng). `reduce` trả ảnh mới
    KHÔNG mang `info`, phải chép `icc_profile`/`exif` sang để hai bước sau chạy đúng.
    """
    im.load()
    small = im.reduce(n)
    for k in ("icc_profile", "exif"):
        if k in im.info:
            small.info[k] = im.info[k]
    return small


# =================================================================================================
# QUẢN LÝ MÀU ICC — MỘT CỬA DUY NHẤT, NGAY LÚC NẠP
# =================================================================================================
# VẤN ĐỀ NGƯỜI DÙNG THẤY: ảnh Adobe RGB nhạt hẳn màu bão hoà khi xuất, ảnh Display-P3 thì cháy —
# vì `cv2.imdecode` VỨT hồ sơ ICC và cả pipeline coi mọi giá trị pixel là sRGB. Đo trên bộ ảnh
# `bench/icc/` (cùng nội dung, ba hồ sơ): kênh R lệch tới 144/255, ΔE76 trung bình ~10 — mức mắt
# thường thấy rõ (ΔE 2 đã thấy).
#
# CHỮA Ở ĐÂY chứ không rải trong pipeline: `imread` là cửa đọc BẮT BUỘC của cả repo (xem đầu
# mục trên), nên chuẩn hoá về sRGB ngay sau decode là mọi đường — preview, export, /thumb,
# /analyze, ảnh nền thay phông, lớp design — cùng đi qua MỘT phép chuyển, không đường nào lọt.
#
# BA LUẬT GIỮ AN TOÀN:
#   · Ảnh KHÔNG có ICC, hoặc ICC chính là sRGB → trả nguyên mảng decode, TRÙNG BIT đường cũ
#     (test_icc.py chứng minh bằng sha256 file xuất trước/sau vá).
#   · Chỉ đụng ảnh uint8 3/4 kênh — ảnh xám và 16-bit đi qua nguyên vẹn (xám không có hệ màu
#     để chuyển; 16-bit hiếm và LittleCMS xử lý kiểu khác, thà giữ nguyên còn hơn đổi sai).
#   · ICC hỏng/lạ (CMYK, file rách...) → bỏ qua như không có, KHÔNG ném — một hồ sơ màu rách
#     không được phép làm "app không mở được ảnh".
#
# Phép chuyển KHÔNG đụng hình học — xoay EXIF (cv2 tự áp) trước hay sau đều cùng kết quả, vì
# đây là ánh xạ từng pixel.

#: Transform LittleCMS đã dựng, khoá theo md5(bytes hồ sơ). Giá trị None = "hồ sơ này chính là
#: sRGB, khỏi chuyển". Dựng transform tốn ~ms và profile lặp lại theo máy ảnh/app xuất, nên một
#: buổi 40 ảnh chỉ dựng 1-2 lần. Trần 8 mục: mỗi mục vài KB, tràn thì xoá cả (gần như không xảy ra).
_ICC_XFORMS: dict[bytes, "object | None"] = {}
_ICC_LOCK = threading.Lock()


def _icc_transform(icc: bytes):
    """
    Transform `hồ sơ nhúng → sRGB`, hoặc None nếu hồ sơ đã là sRGB / không dựng được.

    Relative colorimetric + bù điểm đen — đúng mặc định Photoshop khi đổi hệ màu ảnh: giữ
    nguyên toạ độ màu đo được, màu ngoài gamut sRGB thì kẹp về biên. (Adobe RGB / P3 là hồ sơ
    ma trận, LittleCMS vốn chỉ có bảng colorimetric cho chúng, nên chọn perceptual cũng ra
    cùng số — chọn tường minh để hành vi không đổi nếu gặp hồ sơ có LUT perceptual thật.)
    """
    key = hashlib.md5(icc).digest()
    with _ICC_LOCK:
        if key in _ICC_XFORMS:
            return _ICC_XFORMS[key]
    try:
        import io

        from PIL import ImageCms

        prof = ImageCms.getOpenProfile(io.BytesIO(icc))
        desc = (ImageCms.getProfileDescription(prof) or "").lower()
        # Nhận diện sRGB qua phần mô tả ("sRGB IEC61966-2.1", "sRGB built-in"...): bytes hồ sơ
        # sRGB mỗi phần mềm nhúng một khác, so bytes sẽ chuyển thừa — mà chuyển thừa là mất
        # lời hứa trùng-bit của ảnh sRGB.
        # NOCACHE: tắt bộ nhớ đệm 1-pixel bên trong LittleCMS — đó là trạng thái ghi chung
        # DUY NHẤT của một transform, tắt đi thì cùng một transform dùng được từ nhiều dải
        # `pmap` song song. Đã đo: kết quả TRÙNG BIT với bản có cache chạy một luồng.
        tf = None if "srgb" in desc else ImageCms.buildTransform(
            prof, ImageCms.createProfile("sRGB"), "RGB", "RGB",
            renderingIntent=ImageCms.Intent.RELATIVE_COLORIMETRIC,
            flags=ImageCms.Flags.BLACKPOINTCOMPENSATION | ImageCms.Flags.NOCACHE)
    except Exception:
        tf = None                                     # hồ sơ rách/lạ: coi như không có
    with _ICC_LOCK:
        if len(_ICC_XFORMS) >= 8:
            _ICC_XFORMS.clear()
        _ICC_XFORMS[key] = tf
    return tf


def _icc_bytes(p: Path, du_lieu: bytes | bytearray | None = None) -> bytes | None:
    """
    Hồ sơ ICC nhúng trong file, đọc từ HEADER — không giải mã pixel nên rẻ (~0.1ms).

    Có `du_lieu` (bytes đã qua cửa chặn-có-biên của `imread`) thì đọc từ RAM, KHÔNG mở lại
    file: đây từng là cú chạm đĩa thứ hai không biên ngay sau cú đọc chính (mũi RB §6B).
    """
    try:
        import io as _io

        from PIL import Image

        Image.MAX_IMAGE_PIXELS = None                 # ảnh 45MP+ vẫn phải đọc được header
        with Image.open(_io.BytesIO(du_lieu) if du_lieu is not None else str(p)) as im:
            icc = im.info.get("icc_profile")
        return icc or None
    except Exception:
        return None                                   # PIL không đọc nổi định dạng → coi như không ICC


def _ve_srgb(img: np.ndarray | None, p: Path,
             du_lieu: bytes | bytearray | None = None) -> np.ndarray | None:
    """
    Chuẩn hoá ảnh vừa decode về sRGB nếu file nhúng hồ sơ màu khác — ảnh Adobe RGB không còn
    nhạt màu, ảnh Display-P3 không còn cháy màu khi xuất. Mọi trường hợp còn lại trả NGUYÊN
    mảng đầu vào, không copy. `du_lieu`: xem `_icc_bytes`.
    """
    if img is None or img.ndim != 3 or img.dtype != np.uint8 or img.shape[2] not in (3, 4):
        return img
    icc = _icc_bytes(p, du_lieu)
    if not icc:
        return img
    tf = _icc_transform(icc)
    if tf is None:
        return img
    try:
        # Kênh alpha (PNG design/nền RGBA) là ĐỘ TRONG, không phải màu — tách ra, chuyển ba
        # kênh màu, ghép lại nguyên vẹn.
        rgb = cv2.cvtColor(img, cv2.COLOR_BGRA2RGB if img.shape[2] == 4 else cv2.COLOR_BGR2RGB)
        bgr = cv2.cvtColor(_ap_icc_rgb(rgb, tf), cv2.COLOR_RGB2BGR)
        return np.dstack([bgr, img[..., 3]]) if img.shape[2] == 4 else bgr
    except Exception:
        return img                                    # lỗi giữa chừng: thà sai màu như cũ còn hơn mất ảnh


def _ap_icc_rgb(rgb: np.ndarray, tf) -> np.ndarray:
    """
    Áp transform ICC lên mảng RGB uint8, chia dải qua `pmap`.

    Vì sao đáng chia dải: LittleCMS chạy MỘT luồng, và trên ảnh 45MP nó tốn ~1.7s — cộng thẳng
    vào thời gian mở ảnh Adobe RGB/P3. Phép chuyển là TỪNG PIXEL (đúng điều kiện duy nhất của
    `pmap`), transform dựng với NOCACHE nên không có trạng thái ghi chung; đo trên 45MP: chia
    dải còn ~0.34s và TRÙNG BIT bản một luồng — khẳng định đó nằm trong tests/test_icc.py theo
    đúng lệ "mỗi chỗ dùng pmap phải kèm phép thử trùng bit".

    KHÔNG dùng tham số in-place của `applyTransform`: tên nó đổi giữa các đời PIL (inPlace →
    inplace) — gọi sai tên là TypeError bị nuốt ở nơi gọi và ảnh lặng lẽ giữ nguyên màu sai,
    đúng cái lỗi im lặng mà cửa ICC này sinh ra để trị.
    """
    from PIL import Image, ImageCms

    return pmap(lambda a: np.asarray(ImageCms.applyTransform(Image.fromarray(a), tf)), rgb)


# =================================================================================================
# ĐỌC FILE NGUỒN CÓ BIÊN — ổ chết không được treo worker vĩnh viễn (mũi RB §6B, 28/08)
# =================================================================================================
# VẤN ĐỀ: `np.fromfile` (và mọi `open`/`read`/`stat` thường) chặn TRONG SYSCALL. Trên một ổ đã
# rút/chết hay một mount mạng đứt, syscall ấy có thể KHÔNG BAO GIỜ trả về — worker xuất giữ job
# mãi mãi, Cancel vô nghĩa (cờ huỷ chỉ được kiểm GIỮA các bước), UI kẹt «đang xuất» vĩnh viễn.
#
# CÁCH CHỮA: cú đọc chạy trong một LUỒNG daemon, luồng gọi chờ theo NHỊP TIẾN ĐỘ. Không phải
# timeout tổng — một file 500 MB trên ổ mạng 1 MB/s là HỢP LỆ và cần ~8 phút; thứ phân biệt «ổ
# chậm» với «ổ chết» là CÓ TIẾN ĐỘ hay không: mỗi chunk đọc xong đặt lại đồng hồ, chỉ khi KHÔNG
# một byte nào về trong `_DOC_TREO_GIAY` giây mới coi là treo. Khi treo: ném `NguonKhongPhanHoi`
# NÊU TÊN file, luồng đọc bị BỎ RƠI (daemon) — pthread_cancel trên macOS không an toàn, tiến
# trình con giết được thì trả giá một lần fork+pipe MỖI ảnh trên đường nóng nhất của app; một
# luồng mồ côi kẹt trong syscall không ăn CPU, và chỉ tồn tại đúng ở ca bệnh (ổ chết) vốn dĩ
# sắp kết thúc bằng người dùng rút phích/đổi ổ.
#
# NGƯỠNG 20 s — CÓ SỐ ĐO BIỆN MINH (đo 28/08, test_doc_treo.py in lại mỗi lần chạy):
#   · SSD local (máy dev):    chunk 8 MB đầu tiên về sau ~0,4 ms — cách ngưỡng ~50 000 lần;
#   · HDD ngoài quay lại từ standby (spec các hãng): 5–10 s cho byte đầu — vẫn còn biên ×2;
#   · ổ mạng chậm hợp lệ:     chỉ cần ≥ 1 byte/20 s là không bao giờ bị đánh oan (đồng hồ đặt
#     lại theo CHUNK, xem test «fifo nhỏ giọt» — tổng thời gian đọc VƯỢT ngưỡng vẫn xanh).
# Chỉnh được qua env RETOUCH_DOC_TREO_GIAY khi studio có ổ đặc biệt chậm hơn nữa.

#: Số giây KHÔNG CÓ TIẾN ĐỘ (không phải tổng thời gian đọc) trước khi coi nguồn là treo.
_DOC_TREO_GIAY = float(os.environ.get("RETOUCH_DOC_TREO_GIAY", "20"))
#: Cỡ chunk một nhịp đọc — 8 MB: đủ to để tốc độ đọc tuần tự không tụt, đủ nhỏ để nhịp tiến độ
#: dày (SSD ~1 GB/s là ~8 ms/nhịp; ổ mạng 10 MB/s là ~0,8 s/nhịp — đều dày hơn ngưỡng rất xa).
_DOC_CHUNK = 8 * 1024 * 1024


class NguonKhongPhanHoi(OSError):
    """Ổ chứa file nguồn không phản hồi — khác «file không tồn tại» và khác «ổ chậm»."""

    def __init__(self, path: Path, giay: float):
        super().__init__(f"Ổ chứa ảnh không phản hồi sau {giay:.0f}s: {path} — "
                         f"ổ có thể đã bị rút hoặc mất kết nối.")
        # `filename` để service.py nhận diện đây là lỗi phía NGUỒN (đường đọc) — xem
        # `_render_batch`: nó lấy `exc.filename` làm đường dẫn in cho người dùng.
        self.filename = str(path)


def _doc_bytes_tho(p: Path, nhip: list[float]) -> bytearray | None:
    """
    Thân cú đọc, chạy TRONG luồng daemon: stat + đọc theo chunk, mỗi chunk đặt lại `nhip[0]`.

    Trả None cho «không phải file thường» — GIỮ NGUYÊN hợp đồng cũ của `imread` (trước đây
    `p.is_file()` đứng ngoài; nay stat cũng phải nằm trong biên vì stat trên mount chết cũng
    treo y như read). Cấp phát ĐÚNG cỡ file rồi `readinto` — không phình RAM hơn `np.fromfile`.
    """
    if not p.is_file():
        return None
    nhip[0] = time.monotonic()
    co = p.stat().st_size
    dem = bytearray(co)
    view = memoryview(dem)
    da_doc = 0
    with open(p, "rb") as f:
        while da_doc < co:
            k = f.readinto(view[da_doc:da_doc + _DOC_CHUNK])
            nhip[0] = time.monotonic()
            if not k:                                 # file co lại giữa chừng: giữ phần đã đọc
                del view                              # memoryview sống thì bytearray không resize được
                del dem[da_doc:]
                return dem
            da_doc += k
    return dem


def doc_file_co_bien(path, timeout: float | None = None,
                     _doc=None) -> bytearray | None:
    """
    Đọc trọn file thành bytes với biên «không tiến độ» — cửa đọc DUY NHẤT mà `imread` chạm đĩa.

    Trả None nếu path không phải file thường (hợp đồng cũ của imread); ném `NguonKhongPhanHoi`
    nếu nguồn không nhúc nhích trong `timeout` giây. `_doc` chỉ dành cho test (tiêm một thân
    đọc treo thật bằng FIFO — xem tests/test_doc_treo.py).
    """
    p = Path(path)
    gioi_han = _DOC_TREO_GIAY if timeout is None else timeout
    nhip = [time.monotonic()]
    ket: list = [None]
    xong = threading.Event()

    def _chay() -> None:
        try:
            ket[0] = (_doc or _doc_bytes_tho)(p, nhip)
        except BaseException as exc:                  # noqa: BLE001 — chuyển nguyên cho luồng gọi
            ket[0] = exc
        finally:
            xong.set()

    t = threading.Thread(target=_chay, daemon=True, name="retouch-doc-nguon")
    t.start()
    # Chờ theo nhịp ngắn để soi tiến độ; `xong` set là ra ngay, không cộng trễ lên đường nóng.
    while not xong.wait(min(0.25, gioi_han / 4)):
        if time.monotonic() - nhip[0] > gioi_han:
            raise NguonKhongPhanHoi(p, gioi_han)
    if isinstance(ket[0], BaseException):
        raise ket[0]
    return ket[0]


def imread(path, flags: int = cv2.IMREAD_COLOR) -> np.ndarray | None:
    """
    Đọc ảnh, an toàn với đường dẫn Unicode trên mọi hệ điều hành. Kèm HEIC/HEIF và RAW.

    BA ĐƯỜNG GIẢI MÃ, MỘT CỬA: OpenCV cho jpg/png/tif/webp/bmp · Pillow + pillow-heif cho
    HEIC/HEIF · LibRaw (rawpy) cho `.cr2 .cr3 .nef .arw` (xem `_RAW_ONLY`). Chọn theo ĐUÔI
    chứ không theo nội dung, cùng lệ với nhánh HEIC đã chạy từ lâu.

    Ảnh nhúng hồ sơ màu khác sRGB (Adobe RGB, Display-P3...) được chuyển về sRGB NGAY TẠI ĐÂY
    — xem mục «QUẢN LÝ MÀU ICC» bên trên. Mọi nơi trong engine nhận ảnh từ hàm này đều được
    phép tiếp tục giả định sRGB như trước nay.

    File hỏng/thiếu → None như trước nay; riêng Ổ KHÔNG PHẢN HỒI → ném `NguonKhongPhanHoi`
    (mũi RB §6B): trả None ở ca đó là nói dối «file hỏng» về một cái ổ đã chết, còn để syscall
    tự nhiên là worker treo vĩnh viễn. Mọi cú chạm đĩa của hàm này (stat + bytes + header ICC)
    đi qua MỘT lần `doc_file_co_bien`; decode chạy trên RAM nên trùng bit đường cũ.
    """
    p = Path(path)
    du_lieu = doc_file_co_bien(p)
    if du_lieu is None or len(du_lieu) == 0:
        return None
    duoi = p.suffix.lower()
    if duoi in _PILLOW_ONLY:
        return _imread_pillow(p, flags, du_lieu)
    if duoi in _RAW_ONLY:
        return _imread_raw(p, flags, du_lieu)
    return _ve_srgb(cv2.imdecode(np.frombuffer(du_lieu, dtype=np.uint8), flags), p, du_lieu)


def imwrite(path, img: np.ndarray, params: list[int] | None = None) -> bool:
    """
    Ghi ảnh, an toàn với đường dẫn Unicode. Định dạng suy từ phần mở rộng.

    GHI ATOMIC (17/08): ra file `.part` CÙNG thư mục rồi `os.replace` — app chết/shutdown giữa
    lô export (nay là chuyện CHỦ ĐỘNG: engine tự tắt theo tiến trình cha) không bao giờ để lại
    một file cụt MANG ĐÚNG TÊN như đã xuất xong; file đích hoặc nguyên vẹn hoặc không tồn tại.
    Cùng thư mục là bắt buộc: os.replace chỉ atomic trong một filesystem.
    Lời hứa ấy phủ tới ca MÁY mất điện nhờ HM-KT-23: đổi tên đi qua `chot_file_ben`
    — ép ruột `.part` xuống đĩa TRƯỚC khi đổi tên, ép thư mục SAU (xem `ghi_ben.py`).
    """
    p = Path(path)
    ok, buf = cv2.imencode(p.suffix or ".png", img, params or [])
    if not ok:
        return False
    p.parent.mkdir(parents=True, exist_ok=True)
    part = p.with_name(p.name + ".part")
    try:
        buf.tofile(str(part))
        chot_file_ben(part, p)
    except OSError:
        # Dọn mảnh dở rồi ném tiếp — người gọi (render_file/service) đã có đường báo lỗi.
        try:
            part.unlink(missing_ok=True)
        finally:
            raise
    return True

# --------------------------------------------------------------------------------------
# Chuyển đổi
# --------------------------------------------------------------------------------------


def to_float(img: np.ndarray) -> np.ndarray:
    """uint8 BGR → float32 BGR 0..1. uint16 (ảnh 16-bit — HM-KT-28) ÷ 65 535; float giữ nguyên.

    Nhánh uint16 trước HM-KT-28 là BẪY: rơi vào `astype` trần ⇒ 0..65 535 ⇒ ảnh trắng xoá. Khi ấy
    chưa đường nào đưa uint16 tới đây (`imread` mặc định ép 8-bit) nên bẫy chưa nổ."""
    if img.dtype == np.uint8:
        return img.astype(np.float32) / 255.0
    if img.dtype == np.uint16:
        return img.astype(np.float32) / 65535.0
    return img.astype(np.float32)


def to_u8(img: np.ndarray) -> np.ndarray:
    """float32 0..1 → uint8, có clip."""
    return pmap(lambda a: np.clip(a * 255.0 + 0.5, 0, 255).astype(np.uint8), img)


def linear(img: np.ndarray) -> np.ndarray:
    """
    sRGB gamma → linear. Dùng trước mọi phép tone/màu.

    `cv2.pow` chứ không phải `**` của numpy: đo trên ảnh 1600px là 14.7ms so với 27.1ms. Phép
    này chạy vài lần trong mỗi khung preview nên khoản chênh đó nằm thẳng trên đường đi mà
    người dùng cảm nhận được.
    """
    return pmap(_linear_band, img)


def _linear_band(img: np.ndarray) -> np.ndarray:
    # TẠI CHỖ (EN-02, 22/08): bản cũ `np.where(img <= t, img / 12.92, cv2.pow((x + a) / b, g))`
    # sinh 5 bản sao toàn dải cùng lúc (x, x+a, /b, pow, where) — chạy qua `pmap` là mọi dải
    # cùng đỉnh nên tổng = 5 × 537 MB ở 45 MP; tracemalloc bắt đúng 1 665 MB + 512 MB tại
    # hai dòng này là khoản lớn nhất ở đỉnh RAM xuất (5,82 GB). Cùng phép toán float32 theo
    # cùng thứ tự (cộng, chia, pow, chọn) nên TRÙNG BIT — test_ram_xuat canh bằng so mảng.
    # Giờ còn 2 bản + 1 mặt nạ bool.
    lo = img / 12.92
    x = np.ascontiguousarray(np.maximum(img, 0.0))   # cv2 `dst=` đòi bố cục Mat; thường không chép
    x += 0.055
    x /= 1.055
    cv2.pow(x, 2.4, dst=x)
    np.copyto(x, lo, where=(img <= 0.04045))
    return x


def gamma(img: np.ndarray) -> np.ndarray:
    """linear → sRGB gamma. Xem ghi chú `cv2.pow` ở `linear`."""
    return pmap(_gamma_band, img)


def _gamma_band(img: np.ndarray) -> np.ndarray:
    # Tại chỗ như `_linear_band` — cùng lý do, cùng bằng chứng trùng bit.
    c = np.ascontiguousarray(np.maximum(img, 0))
    lo = c * 12.92
    mask = c <= 0.0031308
    cv2.pow(c, 1 / 2.4, dst=c)
    c *= 1.055
    c -= 0.055
    np.copyto(c, lo, where=mask)
    return c



# --------------------------------------------------------------------------------------
# TRẦN LUỒNG — bao nhiêu nhân thì một tiến trình engine được phép cầm
# --------------------------------------------------------------------------------------
#
# VẤN ĐỀ NGƯỜI DÙNG THẤY: mở hai cửa sổ app, hoặc xuất một mẻ trong khi vẫn kéo thanh trượt ở
# ảnh khác, thì CẢ HAI đều chậm hơn khi chạy một mình. Không phải vì máy yếu — vì mỗi tiến trình
# tưởng cả máy là của nó. OpenCV mặc định lấy HẾT số nhân logic, `core.POOL` lấy thêm một mớ
# nữa, và onnxruntime lại một mớ nữa. Hai tiến trình như vậy là hơn hai chục luồng tranh 10 nhân;
# hệ điều hành chuyển ngữ cảnh liên tục và không ai xong sớm hơn.
#
# VÌ SAO KHÔNG CHỌN "MỘT NỬA SỐ NHÂN": vì trường hợp thường gặp nhất vẫn là MỘT lượt, MỘT ảnh —
# và ở đó trần thấp là mất tốc độ thật. Trần mặc định vì thế lấy đúng số nhân HIỆU NĂNG của máy.
# Trên Apple Silicon, hai nhân tiết kiệm điện chạy chậm hơn nhiều lần; ném việc cho chúng trong
# một phép có rào đồng bộ nghĩa là tám nhân nhanh ngồi chờ hai nhân chậm.
#
# Muốn hạ thấp hơn (máy dựng bản, chạy mẻ nền) thì đặt biến môi trường `RETOUCH_THREADS`.
_PERF_CORES: "int | None" = None


def _perf_cores() -> int:
    """Số nhân HIỆU NĂNG. Trên máy không phân loại nhân thì lùi về "tổng trừ hai"."""
    global _PERF_CORES
    if _PERF_CORES is None:
        total = os.cpu_count() or 4
        n = max(2, total - 2)
        if sys.platform == "darwin":
            try:
                import subprocess
                out = subprocess.run(["sysctl", "-n", "hw.perflevel0.logicalcpu"],
                                     capture_output=True, text=True, timeout=2).stdout.strip()
                v = int(out)
                if 1 <= v <= total:
                    n = v
            except Exception:
                pass
        _PERF_CORES = n
    return _PERF_CORES


def thread_cap() -> int:
    """
    Trần luồng cho tiến trình engine này. `RETOUCH_THREADS` ghi đè được.

    ⚠ HẠ TRẦN CÓ THỂ ĐỔI BIT CUỐI CỦA ẢNH. Vài phép của OpenCV cộng dồn theo thứ tự dải, nên
    đổi số luồng là đổi thứ tự cộng số thực. Bản mặc định giữ đúng con số máy này vẫn đang dùng
    nên ảnh KHÔNG đổi (đã đo sha256 trước/sau, xem `tests/`); còn ai tự đặt `RETOUCH_THREADS`
    thì phải tự đo lại nếu cần ảnh trùng khít với một mẻ đã xuất trước đó.
    """
    raw = os.environ.get("RETOUCH_THREADS", "").strip()
    if raw:
        try:
            n = int(raw)
            if n >= 1:
                return min(n, os.cpu_count() or n)
        except ValueError:
            pass
    return _perf_cores()


# --------------------------------------------------------------------------------------
# Chia dải nhiều luồng cho các phép TỪNG PIXEL
# --------------------------------------------------------------------------------------
#
# NumPy chạy MỘT luồng. `a*b`, `np.where`, `np.clip`, `.astype` đều một nhân, và ở ảnh 45 MP thì
# mỗi phép như vậy là một lượt 537 MB đi qua bus trên đúng một nhân. Đo trên máy 10 nhân: engine
# chỉ dùng khoảng 2–3 nhân, phần còn lại nằm không trong khi người dùng chờ.
#
# ĐIỀU KIỆN DUY NHẤT ĐỂ DÙNG HÀM NÀY: phép biến đổi phải KHÔNG CÓ BÁN KÍNH KHÔNG GIAN — pixel ra
# chỉ được đọc đúng pixel vào cùng toạ độ. Blur, morphology, distanceTransform, guided filter,
# resize đều KHÔNG đủ điều kiện: chúng đọc hàng xóm, và hàng xóm nằm ở dải bên cạnh. Áp nhầm
# không ném ngoại lệ — nó để lại một VẾT NỐI ở mỗi ranh giới dải. Đo được trên đối chứng âm:
# 2.59/255, đủ để nhìn thấy trên da trơn.
#
# Vì lỗi đó câm lặng, mỗi chỗ dùng `pmap` phải kèm một khẳng định `max|Δ| == 0` so với bản một
# luồng — xem `tests/test_pmap.py`. Không có phép thử đó thì đừng thêm chỗ dùng mới.
#
# KHÔNG lồng `pmap` trong `pmap`, và KHÔNG dùng cho hàm đã gọi OpenCV: OpenCV tự chia luồng sẵn,
# chồng thêm một tầng nữa thành 10×10 luồng tranh nhau và CHẬM ĐI. Đây là lý do `to_lab`,
# `from_lab` (đều là `cv2.cvtColor`) KHÔNG dùng `pmap` dù nhìn thì rất giống ứng viên.
#
# `max_workers` đi theo trần luồng ở trên. Trên máy đang dùng, trần = 8 nhân hiệu năng = đúng
# con số `cpu_count() - 2` mà dòng này vẫn dùng từ trước, nên KHÔNG có gì đổi và ảnh xuất ra
# trùng khít — chỗ này chỉ khiến `RETOUCH_THREADS` có tác dụng thật thay vì chỉ ghìm OpenCV.
POOL = ThreadPoolExecutor(max_workers=max(2, min((os.cpu_count() or 4) - 2, thread_cap())),
                          thread_name_prefix="px")

#: Dưới ngưỡng này thì chi phí điều phối luồng ăn hết phần lãi. Ảnh xem trước cao 1600 dòng nên
#: vẫn chia được 8 dải; hàng loạt mảng nhỏ trong mask thì không, và đó là chủ ý.
_MIN_ROWS = 128

#: Cờ "đang ở trong một dải". BẮT BUỘC, không phải tối ưu: `pmap` lồng nhau trên CÙNG một pool là
#: KHOÁ CHẾT. 8 worker đang chạy dải, mỗi worker nộp thêm 8 task vào đúng pool đó rồi ngồi chờ —
#: không worker nào rảnh để nhận, và engine treo vĩnh viễn. Chuyện này xảy ra thật ngay khi một
#: hàm đã `pmap` (ví dụ `to_lab`) được gọi từ trong thân một hàm đã `pmap` khác, mà người viết
#: hàm ngoài không có cách nào biết. Nên chặn ở đây, một lần, thay vì bắt mọi chỗ gọi phải nhớ.
_IN_BAND = threading.local()


def pmap(fn, img: np.ndarray, *aligned: np.ndarray) -> np.ndarray:
    """
    Áp `fn` theo từng dải ngang song song. Chỉ dùng cho phép TỪNG PIXEL — xem ghi chú ở trên.

    Các mảng `aligned` phải cùng số hàng; mỗi worker nhận cùng lát cắt của mọi đầu vào.
    Kết quả PHẢI trùng từng bit với `fn(img, *aligned)`: cùng phép tính, cùng dữ liệu, chỉ khác nhân nào
    chạy dải nào. Không có phép cộng dồn nào bắc qua ranh giới dải nên không có sai số thứ tự.
    """
    h = int(img.shape[0])
    if any(int(a.shape[0]) != h for a in aligned):
        raise ValueError("pmap inputs must have the same row count")
    n = min(POOL._max_workers, max(1, h // _MIN_ROWS))
    if n <= 1 or getattr(_IN_BAND, "on", False):
        return fn(img, *aligned)

    # Thăm dò bằng MỘT dòng để biết dtype và số kênh đầu ra, thay vì gom danh sách rồi
    # `np.concatenate` — cách kia tốn thêm nguyên một lượt sao chép toàn ảnh, đúng thứ đang
    # muốn tiết kiệm. Với phép từng pixel thì một dòng là mẫu hợp lệ.
    probe = fn(img[:1], *(a[:1] for a in aligned))
    out = np.empty((h,) + probe.shape[1:], probe.dtype)
    edge = [round(i * h / n) for i in range(n + 1)]

    def band(i: int) -> None:
        _IN_BAND.on = True
        try:
            a, b = edge[i], edge[i + 1]
            out[a:b] = fn(img[a:b], *(v[a:b] for v in aligned))
        finally:
            _IN_BAND.on = False

    list(POOL.map(band, range(n)))
    return out


def pbands(fn, h: int, min_rows: "int | None" = None) -> None:
    """
    Gọi `fn(a, b)` cho từng dải hàng `[a, b)` của `range(h)`, song song trên `POOL`. Không trả gì:
    `fn` TỰ GHI kết quả vào mảng đích đã cấp sẵn, đúng lát `[a:b]` của nó.

    Biến thể của `pmap` cho hai ca `pmap` không phục vụ được (25/09, `hairrestore`):
      · dải cần đọc TOÀN mảng nguồn chứ không chỉ lát cùng hàng — `cv2.remap` với bảng toạ độ
        chia dải nhưng ảnh nguồn nguyên vẹn: pixel ra chỉ phụ thuộc đúng một ô bảng của nó,
        nên chia theo HÀNG RA là chính xác, dù pixel được đọc nằm ở dải khác;
      · một dải ghi nhiều mảng ra, hoặc gom số đếm theo dải.
    Cùng điều kiện với `pmap`: mỗi phần tử ra phải tính bằng CÙNG dãy phép, CÙNG thứ tự như bản
    một luồng — chỉ khác nhân nào chạy hàng nào. Mỗi chỗ dùng phải có hàng `max|Δ| == 0` trong
    `tests/test_pmap.py`. Cùng cờ `_IN_BAND` nên gọi lồng thì chạy thẳng, không khoá chết.
    `min_rows` hạ được khi «hàng» là một việc to (ví dụ một cột trung vị); None ⇒ `_MIN_ROWS`
    đọc LÚC GỌI (bộ kiểm nâng nó lên để ép một luồng).
    """
    h = int(h)
    n = min(POOL._max_workers, max(1, h // max(1, int(_MIN_ROWS if min_rows is None else min_rows))))
    if n <= 1 or getattr(_IN_BAND, "on", False):
        if h > 0:
            fn(0, h)
        return
    edge = [round(i * h / n) for i in range(n + 1)]

    def band(i: int) -> None:
        _IN_BAND.on = True
        try:
            fn(edge[i], edge[i + 1])
        finally:
            _IN_BAND.on = False

    list(POOL.map(band, range(n)))


def px(ipd: float, k: float, minimum: int = 1) -> int:
    """
    Đổi một hệ số theo-IPD thành số pixel LẺ (Gaussian cần kernel lẻ).

    `k` là tỉ lệ so với khoảng cách hai đồng tử. Ví dụ k=0.06 trên khuôn mặt có IPD 330px
    ra 19px; cùng k đó trên proxy IPD 96px ra 5px — cùng một hiệu ứng thị giác ở hai độ
    phân giải. Đó là toàn bộ lý do hàm này tồn tại.
    """
    v = int(round(ipd * k))
    v = max(minimum, v)
    return v | 1


# --------------------------------------------------------------------------------------
# Bộ lọc
# --------------------------------------------------------------------------------------


def blur(img: np.ndarray, radius: int) -> np.ndarray:
    """Gaussian, kernel lẻ, sigma để OpenCV tự suy từ kernel."""
    r = max(1, int(radius)) | 1
    return cv2.GaussianBlur(img, (r, r), 0, borderType=cv2.BORDER_REPLICATE)


#: Được phép hụt bao nhiêu so với trần khổ để đổi lấy đúng tỉ lệ khung. 1% — tức 900 px tụt
#: nhiều nhất còn 891, 1600 px còn 1584. Dưới ngưỡng nhìn thấy, và không phải "hạ chất lượng
#: preview": ảnh nháp không nét hơn khi nó méo.
PROXY_SLACK = 0.01


def proxy_size(full_w: int, full_h: int, cap: int) -> tuple[int, int]:
    """
    Khổ ảnh NHÁP giữ đúng tỉ lệ khung của ảnh gốc.

    LỖI ĐANG CHỮA: bản cũ khoá cạnh dài đúng bằng trần rồi làm tròn từng trục **độc lập**. Ảnh
    máy 8192×5464 ra ảnh nháp 900×600 — tỉ lệ 1,5000 trong khi file gốc là 1,4993. Lệch
    **0,049%**. Nhỏ đến mức không ai nhìn thấy, nhưng nó có nghĩa là **thứ Đại ca duyệt trên màn
    hình không phải đúng thứ ra file**: khung hình bị kéo giãn theo một trục, và không có một
    con số tỉ lệ nào chữa được — vì có tới HAI tỉ lệ khác nhau, một cho mỗi trục.

    Cách chữa: đừng bám chết vào cạnh dài. Thử vài khổ hụt một chút so với trần và lấy khổ nào
    khớp tỉ lệ nhất. Ảnh nháp mất nhiều nhất 1% chiều dài — mắt không thấy — còn tỉ lệ khung thì
    khớp hơn hàng chục lần.

    ĐO ĐƯỢC (ảnh máy 8192×5464):
        nháp 900 px    900×600  lệch 0,0488%  →  898×599  lệch 0,0069%   (nhỏ đi 7,1 lần)
        xem 1600 px   1600×1067 lệch 0,0176%  → 1598×1066 lệch 0,0137%
    Máy 3:2 chẵn (6000×4000) và 4:3 (4032×3024) thì ra **đúng 0,0000%**.

    Ảnh đã nhỏ hơn trần thì trả nguyên khổ cũ — không phóng to bao giờ.
    """
    W, H = int(full_w), int(full_h)
    cap = int(cap)
    if cap <= 0 or max(W, H) <= cap:
        return W, H
    long_side, short_side = (W, H) if W >= H else (H, W)
    r = short_side / long_side
    lo = max(1, int(round(cap * (1.0 - PROXY_SLACK))))

    best = None
    for l in range(cap, lo - 1, -1):
        s = max(1, round(r * l))
        err = abs(s / l - r)
        # `-l` để khi hai khổ lệch bằng nhau thì lấy khổ LỚN hơn — không đánh đổi pixel lấy
        # một con số đẹp mà không mua được gì.
        key = (err, -l)
        if best is None or key < best[0]:
            best = (key, l, s)
    _, l, s = best
    return (l, s) if W >= H else (s, l)


def dilate_ellipse(mask: np.ndarray, r: int) -> np.ndarray:
    """
    Nở mask nhị phân bằng ĐĨA ellipse OpenCV bán kính `r` — kết quả TRÙNG BIT
    `cv2.dilate(mask, getStructuringElement(MORPH_ELLIPSE, (2r+1, 2r+1))) > 0`, nhưng giá
    O(N) thay vì O(N·r²).

    VÌ SAO CẦN: `hairline_reclaim` nở khối tóc bán kính 0,25·IPD — ảnh cận mặt 45 MP có IPD
    1,7–2,3k px nên r = 420–575, kernel ~1 100² ô: cv2.dilate ăn 27–73 s cho MỘT lời gọi (đo
    22/08: BCPP_03062026_L3_8 79 s/ảnh xuất, demo_train_47 184 s) trong khi distanceTransform
    cùng khổ mất dưới 1 s. Nhưng không thể thay thẳng bằng «khoảng cách Euclid ≤ r»: đĩa
    MORPH_ELLIPSE của OpenCV KHÔNG phải đĩa Euclid — hàng dy của nó rộng
    |dx| ≤ round(√(r²−dy²)), tức là đĩa Euclid «nới nửa pixel theo trục x»; so thẳng với
    distanceTransform lệch 4–11 nghìn px trên mask tổng hợp 33 MP (đo cùng ngày), và px lệch
    nằm đúng mép hành lang thu hồi — không có lý do gì để đổi pixel xuất ra chỉ vì đổi thuật toán.

    CÁCH LÀM TRÙNG BIT: điều kiện hàng ở trên tương đương (|dx| − ½)² + dy² < r² với |dx| ≥ 1,
    cộng thêm cột dx = 0 với |dy| ≤ r. Nửa pixel thì không đặt lên lưới nguyên được, nên dựng
    lưới 2× cả hai chiều (để khoảng cách vẫn đẳng hướng cho cv2): mỗi pixel nguồn (x, y) thành
    hai hạt ở (2x±1, 2y); pixel đích (X, Y) xét ở (2X, 2Y). Khoảng cách Euclid trên lưới đó
    tới hạt gần nhất chính là √((2|dx|−1)² + (2dy)²) = 2·√((|dx|−½)² + dy²) — so với 2r là
    ra điều kiện trên, TỪNG PIXEL. Cột dx = 0 thêm bằng một dilate dọc (kernel 1×(2r+1), rẻ).
    Kiểm 22/08: mask ngẫu nhiên 200×300 r∈{3,5,8,13,21,50} ×5 và mask 5250×6296 r∈{84,422,574}
    — lệch 0 px so với cv2.dilate; thời gian 0,40/0,90/1,15 s so với 0,63/37/73 s.

    BỘ NHỚ: lưới 2× là 4N ô — 33 MP thành 132 MP float32 (528 MB) nếu làm cả tấm. Nên cắt
    về hộp bao của nguồn nới r (ngoài đó kết quả luôn 0) rồi chạy theo DẢI ngang, mỗi dải
    kèm lề r hàng: pixel trong dải có nguồn gần nhất cách ≤ r thì nguồn ấy nằm trong lề nên
    khoảng cách tính trong dải đúng; xa hơn r thì trong dải chỉ có thể xa HƠN — ngưỡng không đổi.
    """
    m = (np.asarray(mask) > 0)
    h, w = m.shape
    out = np.zeros((h, w), bool)
    if r <= 0 or not m.any():
        out |= m
        return out
    ys, xs = np.nonzero(m)
    y0, y1 = max(int(ys.min()) - r, 0), min(int(ys.max()) + r + 1, h)
    x0, x1 = max(int(xs.min()) - r, 0), min(int(xs.max()) + r + 1, w)
    m8 = m[y0:y1, x0:x1].astype(np.uint8)
    hh, ww = m8.shape
    # Cột dx = 0: |dy| ≤ r — dilate dọc, kernel 1 cột nên rẻ kể cả r lớn.
    col = cv2.dilate(m8, np.ones((2 * r + 1, 1), np.uint8)) > 0
    # Dải cao `band` hàng gốc (+ lề r hai đầu) — trần ~300 MB float32 cho bề ngang 6,3k.
    band = max(256, int(12_000_000 // max(ww, 1)))
    res = np.zeros((hh, ww), bool)
    for b0 in range(0, hh, band):
        b1 = min(b0 + band, hh)
        s0, s1 = max(b0 - r, 0), min(b1 + r, hh)
        src = m8[s0:s1]
        sh = np.zeros((2 * src.shape[0], 2 * ww), np.uint8)
        sh[::2, 1::2] = src                 # hạt tại 2x+1
        sh[::2, 1:-2:2] |= src[:, 1:]       # hạt tại 2x−1 = 2(x−1)+1
        d = cv2.distanceTransform(1 - sh, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
        res[b0:b1] = d[2 * (b0 - s0):2 * (b1 - s0):2, ::2] < 2 * r
        del d, sh
    out[y0:y1, x0:x1] = res | col
    return out


def poly_mask(shape, pts: np.ndarray, grow: float = 0.0) -> np.ndarray:
    """
    Tô đặc một đa giác rồi NỞ nó ra `grow` pixel. Trả float32, 0 hoặc 1.

    ĐÂY LÀ KHOẢN NẶNG NHẤT LÚC XUẤT FILE, và lý do nặng thì rất tầm thường.

    Viền mặt được nở thêm 0.25 IPD. Trên ảnh 44,8 MP có khuôn mặt lớn, 0.25 IPD là **427 pixel**
    — tức một cái khuôn hình elip 427×427. Bản cũ tô đa giác lên CẢ KHUNG 5464×8192 rồi bắt
    OpenCV rê cái khuôn ấy qua **toàn bộ 44,8 triệu pixel**, kể cả góc trên bên trái cách khuôn
    mặt bốn nghìn pixel. Đo được **17,4 giây cho MỘT lời gọi** ở ảnh mặt lớn; một mẻ 20 ảnh là
    gần sáu phút Đại ca ngồi nhìn thanh tiến độ.

    Ở đây chỉ đổi CHỖ LÀM VIỆC, không đổi phép tính: cắt về đúng hộp bao quanh đa giác, nới
    thêm đúng bán kính nở, làm việc trong hộp đó rồi dán về khung. Ngoài hộp ấy kết quả **chắc
    chắn bằng 0** — không phải "gần bằng 0", mà bằng 0 theo định nghĩa của phép nở: một pixel
    cách đa giác xa hơn bán kính khuôn thì không khuôn nào với tới được.

    ĐO ĐƯỢC, 6 ảnh 44,8 MP: **0 pixel lệch** so với bản cũ (và mask sau khi làm mềm lệch đúng
    `0.0000/255`), nhanh **2,1× – 7,2×**. Ảnh mặt càng nhỏ so với khung thì lãi càng lớn.

    ⚠ ĐƯỜNG ĐÃ THỬ VÀ ĐÃ BỎ — nở ở thang 1/4 rồi phóng lên. Hồ sơ `bench/GPU-PLAN.md` hứa "sai
    lệch dưới một pixel"; đo thật trên 6 ảnh thì biên xê dịch **6,0 – 7,8 pixel** (trung bình
    2,0), và mask sau khi làm mềm lệch tới **39/255**. Nhanh hơn thật (100–219×) nhưng nó ĐỔI
    ẢNH, nên không dùng. Đừng đưa lại vào mà không đo lại hai con số đó.
    """
    h, w = int(shape[0]), int(shape[1])
    # ĐÚNG NGUYÊN VĂN biểu thức của bản cũ — không đổi sang float64, không đổi thứ tự. Làm tròn
    # ở một kiểu số khác có thể dịch một đỉnh đi một pixel ở đúng những toạ độ rơi vào .5, và
    # đó là loại lệch không ai truy ra được.
    q = np.round(pts).astype(np.int32)
    k = (int(max(1, grow)) | 1) if grow > 0 else 0
    if k <= 1:
        m = np.zeros((h, w), np.uint8)
        cv2.fillPoly(m, [q], 255)
        return m.astype(np.float32) / 255.0

    # `+1` là biên an toàn cho phép làm tròn của `fillPoly`; `min/max` giữ hộp trong khung nên
    # mép hộp trùng mép khung ở đúng những ảnh mà khuôn mặt chạm mép — và ở đó cả hai đường đều
    # thấy "ngoài khung = rỗng", nên kết quả vẫn y hệt.
    r = k // 2
    x0 = max(0, int(q[:, 0].min()) - r - 1)
    x1 = min(w, int(q[:, 0].max()) + r + 2)
    y0 = max(0, int(q[:, 1].min()) - r - 1)
    y1 = min(h, int(q[:, 1].max()) + r + 2)
    out = np.zeros((h, w), np.uint8)
    if x1 > x0 and y1 > y0:
        sub = np.zeros((y1 - y0, x1 - x0), np.uint8)
        cv2.fillPoly(sub, [q - np.int32([x0, y0])], 255)
        # `dilate_ellipse` trùng bit kernel ellipse (k, k) = bán kính k//2 — ở mặt lớn
        # (r = 0,25·IPD ≈ 575) cv2.dilate trong hộp vẫn 1,7 s/lời gọi × 6 lời gọi mỗi ảnh
        # xuất (đo demo_train_47 22/08: 10,2 s); đường DT dưới 0,3 s.
        out[y0:y1, x0:x1] = np.where(dilate_ellipse(sub, r), np.uint8(255), np.uint8(0))
    return out.astype(np.float32) / 255.0


def guided(src: np.ndarray, guide: np.ndarray, radius: int, eps: float) -> np.ndarray:
    """
    Guided filter (He et al. 2010) — làm mượt mà vẫn bám biên của ảnh dẫn đường.

    TỰ VIẾT thay vì dùng `cv2.ximgproc.guidedFilter` vì cái đó nằm trong opencv-contrib, và
    thêm một gói 60 MB chỉ để lấy mười dòng box-filter là cái giá không đáng. Bản này chạy
    trên ảnh nhiều kênh bằng cách xử lý từng kênh với cùng một ảnh dẫn đường xám.

    So với bilateral: guided filter là O(1) theo bán kính, nên ở bán kính lớn — đúng thứ
    frequency separation cần — nó nhanh hơn hẳn và không sinh vệt bậc thang.
    """
    r = max(1, int(radius))
    k = (r * 2 + 1, r * 2 + 1)
    box = lambda a: cv2.boxFilter(a, -1, k, borderType=cv2.BORDER_REPLICATE)

    g = guide if guide.ndim == 2 else cv2.cvtColor(guide, cv2.COLOR_BGR2GRAY)
    g = g.astype(np.float32)
    mean_g = box(g)
    var_g = box(g * g) - mean_g * mean_g

    def one(ch: np.ndarray) -> np.ndarray:
        mean_p = box(ch)
        cov = box(g * ch) - mean_g * mean_p
        a = cov / (var_g + eps)
        b = mean_p - a * mean_g
        return box(a) * g + box(b)

    if src.ndim == 2:
        return one(src.astype(np.float32))
    return cv2.merge([one(src[:, :, i].astype(np.float32)) for i in range(src.shape[2])])


def feather(mask: np.ndarray, radius: int) -> np.ndarray:
    """Làm mềm biên mask. Mask cứng là nguyên nhân số một của viền lộ."""
    return np.clip(blur(mask.astype(np.float32), radius), 0, 1)


def blend(base: np.ndarray, layer: np.ndarray, mask: np.ndarray, amount: float) -> np.ndarray:
    """
    Trộn `layer` lên `base` theo `mask` và `amount` (0..1).

    Đây là hàm mọi module kết thúc bằng nó. `amount` là giá trị slider đã chuẩn hoá; `mask`
    giới hạn vùng tác động. Tách hai thứ ra để slider vẫn chỉnh được cường độ mà không phải
    tính lại mask.
    """
    if amount <= 0:
        return base
    m = mask if mask.ndim == base.ndim else mask[..., None]
    return base * (1 - m * amount) + layer * (m * amount)


# --------------------------------------------------------------------------------------
# Lab — dùng để phân biệt loại khuyết điểm và chỉnh tông da
# --------------------------------------------------------------------------------------


def to_lab(img: np.ndarray) -> np.ndarray:
    """
    float32 BGR 0..1 → Lab. L trong 0..100, a/b trong khoảng -128..127.

    Mụn viêm và tàn nhang tách nhau ở đây chứ không ở RGB: mụn đỏ có a* cao, tàn nhang nâu
    melanin có b* cao. Xem `blemish.classify`.

    KHÔNG `pmap`: `cv2.cvtColor` đã tự chia luồng — đúng như ghi chú ở `POOL` dặn. Từng có một
    bản bọc `pmap` ở đây, mâu thuẫn với chính ghi chú đó; đo lại 02/08 ở 1600px: chia dải làm
    CHẬM ĐI (to_lab 0,75× · from_lab tương tự) vì hai tầng luồng giành nhau. Gỡ 02/08.
    """
    # `np.clip` là một bản sao 537 MB ở 45 MP mà đa số người gọi đã kẹp sẵn (color.apply kẹp
    # trước khi gamma). Kiểm biên trước (hai lượt min/max ~20 ms) và chỉ chép khi cần — không
    # được kẹp tại chỗ lên `img` (bất biến 6: không sửa mảng đầu vào). Trùng bit: clip của
    # mảng đã trong [0,1] là chính nó.
    x = img if (float(img.min()) >= 0.0 and float(img.max()) <= 1.0) else np.clip(img, 0, 1)
    return cv2.cvtColor(x, cv2.COLOR_BGR2Lab)


def from_lab(lab: np.ndarray) -> np.ndarray:
    """Xem ghi chú KHÔNG-`pmap` ở `to_lab` — cùng lý do, cùng phép đo."""
    out = cv2.cvtColor(lab, cv2.COLOR_Lab2BGR)     # mảng mới của cv2 → kẹp tại chỗ, bớt một bản
    return np.clip(out, 0, 1, out=out)


# --------------------------------------------------------------------------------------
# Nhiễu — bước chống-giả
# --------------------------------------------------------------------------------------


def measure_noise(img: np.ndarray, mask: np.ndarray | None = None) -> float:
    """
    Ước lượng độ lệch chuẩn nhiễu bằng toán tử Laplace (Immerkær 1996).

    Cần để TRẢ LẠI đúng lượng grain sau khi làm mịn. Vùng da mịn tuyệt đối nằm cạnh vùng nền
    còn nhiễu là dấu hiệu lộ liễu nhất của ảnh đã qua xử lý — rõ hơn cả việc mất lỗ chân lông.
    """
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
    k = np.array([[1, -2, 1], [-2, 4, -2], [1, -2, 1]], np.float32)
    r = np.abs(cv2.filter2D(g, -1, k))
    if mask is not None:
        m = mask > 0.5
        r = r[m] if m.any() else r
    return float(np.mean(r) * np.sqrt(0.5 * np.pi) / 6.0)


#: Trần khổ được memo cho trường Gaussian của `add_grain` — cùng con số 2,3 MP với
#: `noise._FIELD_MEMO_MAX_PX` (trường (h,w) float64 ở trần này là 18,4 MB; khổ xuất 45 MP
#: đi đường sinh-tươi vì chỉ chạy MỘT lần mỗi ảnh, memo không cứu gì mà RAM thì nổ).
_GRAIN_MEMO_MAX_PX = 2_300_000

#: TẮT MEMO ĐỂ ĐO ĐỐI CHỨNG: `RETOUCH_NO_FIELD_MEMO=1` — CÙNG TÊN BIẾN với memo trường hạt
#: `noise._truong_hat` và field vignette: một công tắc cho trọn họ "memo trường không phụ
#: thuộc nội dung ảnh". Tắt chỉ bỏ ô nhớ, phép toán vẫn đi đường tách (trùng bit như nhau).
_GRAIN_MEMO_OFF = os.environ.get("RETOUCH_NO_FIELD_MEMO") == "1"


class _HatGaussMemo:
    """Memo trường Gaussian — K=2 Ô từ 10/08/2026 (UNIFY PHA 3), trước đó K=1.

    VÌ SAO K=2 CHỨ KHÔNG PHẢI 1 (đo 10/08 khi làm UNIFY PHA 3, kịch bản «xen tầng nháp 600»; luật
    ở `docs/BAY-RETOUCH.md` §K2 — đổi khổ qua lại 1598×1066 ↔ 600×400, 6 lượt gọi: K=1 sinh lại
    trường 6/6 lượt, K=2 chỉ 2/6, `z[0,0]` trùng hệt ở cả 12 lượt):
    khoá là `(h, w, seed)` và KHÔNG phụ thuộc nội dung ảnh, nên thứ duy nhất làm nó trượt
    là ĐỔI KHỔ — tức đúng cảnh máy yếu bật tầng nháp 600 xen giữa tầng nét 1600, mỗi lần
    đổi tầng là sinh lại trường (~9 ms @1600). Hai ô phủ trọn cặp nét+nháp, và đó là toàn
    bộ số tầng mà một phiên làm việc có: xem `pipeline._SESSIONS` khoá `(path, max, draft)`.

    VÌ SAO KHÔNG THEO PHIÊN như ba memo kia: trường này không đọc ảnh, nên hai phiên CÙNG
    KHỔ dùng chung một trường là ĐÚNG và tiết kiệm — dời vào phiên là nhân RAM lên theo số
    ảnh đang mở mà không mua thêm một lượt trúng nào.

    RAM: trần khổ `_GRAIN_MEMO_MAX_PX` giữ nguyên, nên hai ô đầy nhất là 2 × 18,4 MB.
    Đuổi CŨ-NHẤT (mục vừa dùng được đẩy về cuối) — cùng luật với `reshape._Slots`.
    """

    __slots__ = ("lock", "items")

    #: Số ô. Đổi con số này là đổi trần RAM của memo — xem docstring.
    K = 2

    def __init__(self) -> None:
        self.lock = threading.Lock()
        #: [(key, arr)] — cuối danh sách là mục VỪA DÙNG.
        self.items: "list[tuple[tuple, np.ndarray]]" = []

    def get(self, key: tuple) -> "np.ndarray | None":
        """Gọi khi đang cầm `lock`. Trúng thì đẩy mục về cuối (nó vừa được dùng)."""
        for i, (k, a) in enumerate(self.items):
            if k == key:
                if i != len(self.items) - 1:
                    self.items.append(self.items.pop(i))
                return a
        return None

    def put(self, key: tuple, arr: "np.ndarray") -> None:
        """Gọi khi đang cầm `lock`. Ghi đè mục cùng khoá; tràn thì đuổi mục CŨ NHẤT."""
        self.items = [(k, a) for k, a in self.items if k != key]
        self.items.append((key, arr))
        while len(self.items) > self.K:
            self.items.pop(0)

    def clear(self) -> None:
        with self.lock:
            self.items = []


_HAT_GAUSS_MEMO = _HatGaussMemo()


def _truong_gauss(h: int, w: int, seed: int) -> np.ndarray:
    """
    Trường Gaussian CHUẨN sd=1, float64, khoá (h, w, seed) — phần đắt (~9 ms @1600) của
    `add_grain`, tách ra memo được vì KHÔNG phụ thuộc nội dung ảnh lẫn `sigma`.

    VÌ SAO TÁCH ĐƯỢC MÀ VẪN TRÙNG BIT: `Generator.normal(0.0, sigma)` trong C của numpy là
    `0.0 + sigma * random_standard_normal(state)` tính ở double — đúng chuỗi số double mà
    `standard_normal()` trả ra, nhân `sigma` ở double rồi mới ép float32. Nên PHẢI giữ trường
    ở float64 và nhân sigma TRƯỚC `astype(float32)`; đảo thứ tự là lệch bit ngay.

    Mảng memo bị KHOÁ CHỈ-ĐỌC ngay khi cất — bất biến chung với các ô đệm khung. Phép sau
    trong `add_grain` (`z * sigma`) SINH MẢNG MỚI, không ghi vào `z`.
    """
    key = (int(h), int(w), int(seed))
    dung_memo = (not _GRAIN_MEMO_OFF) and int(h) * int(w) <= _GRAIN_MEMO_MAX_PX
    if dung_memo:
        with _HAT_GAUSS_MEMO.lock:
            hit = _HAT_GAUSS_MEMO.get(key)
            if hit is not None:
                return hit
    z = np.random.default_rng(seed).standard_normal((int(h), int(w)))
    if dung_memo:
        z.setflags(write=False)
        with _HAT_GAUSS_MEMO.lock:
            _HAT_GAUSS_MEMO.put(key, z)
    return z


def _hat_thieu_vung_va(img: np.ndarray, mask: np.ndarray) -> float:
    """
    Đo LƯỢNG HẠT CÒN THIẾU của vùng vá so với da/nền lân cận — trả sigma cần rắc thêm.

    VÌ SAO ĐO CHÊNH LỆCH chứ không lấy thẳng sigma của vành: vùng vá không phải lúc nào cũng
    trơ trọi 0 hạt — Telea của healing đã được rắc lại từ trước, blemish giữ nguyên lớp tần
    cao của chính nó. Rắc nguyên sigma của vành lên một vùng CÒN hạt là rắc chồng: nhiễu độc
    lập cộng theo căn bậc hai (tổng = √(sẵn² + thêm²)), vùng vá thành NHIỄU HƠN da quanh —
    đổi khuyết điểm «trơn lì» lấy khuyết điểm «sạn». Nên chỉ rắc đúng phần thiếu:
    thêm = √(vành² − trong²). Vùng đã đủ hay thừa hạt cho ra 0.0 và `add_grain` trả nguyên
    ảnh KHÔNG ĐỔI MỘT BIT — đối chứng âm nằm ngay trong công thức, không cần cổng riêng.

    VÀNH ĐO = dải quanh HỘP BAO của mask (pad nửa cạnh dài hộp, sàn 8 px — vành cỡ đó có
    diện tích ≈ 3 lần vùng vá, đủ mẫu cho ước lượng Immerkær của `measure_noise`). CỐ Ý
    không dùng `cv2.dilate` để dựng vành: bài học `healing._quick_patch` — hạt nhân ellipse
    1.2·r ở cọ 96 px là 231×231 và riêng phép nở mất ~1 900 ms; hộp bao thì chi phí ~0.
    Hai phép đo chạy trên CÙNG một mảnh cắt quanh hộp, nên phần thiên lệch nội dung (kết cấu
    thật cũng bị Laplace đếm là «nhiễu») phần lớn tự triệt tiêu khi lấy hiệu.
    """
    m = mask > 0.5
    rows = m.any(axis=1)
    if not rows.any():
        return 0.0
    cols = m.any(axis=0)
    y0 = int(rows.argmax()); y1 = int(rows.size - rows[::-1].argmax())
    x0 = int(cols.argmax()); x1 = int(cols.size - cols[::-1].argmax())
    pad = max(8, (max(y1 - y0, x1 - x0) + 1) // 2)
    ya, yb = max(0, y0 - pad), min(m.shape[0], y1 + pad)
    xa, xb = max(0, x0 - pad), min(m.shape[1], x1 + pad)
    sub, msub = img[ya:yb, xa:xb], m[ya:yb, xa:xb]
    if msub.all():
        return 0.0          # mask phủ kín cả mảnh cắt — không còn vành nào làm chuẩn để khớp
    trong = measure_noise(sub, msub)
    vanh = measure_noise(sub, ~msub)
    if vanh <= trong:
        return 0.0
    return float(np.sqrt(vanh * vanh - trong * trong))


def add_grain(img: np.ndarray, sigma: float, mask: np.ndarray | None = None,
              seed: int = 12345, khop_hat: bool = False) -> np.ndarray:
    """
    Thêm nhiễu Gaussian đơn sắc. Đơn sắc chứ không theo kênh — nhiễu màu trông như lỗi nén.

    GRAIN-MATCH (ĐỢT 19, theo báo cáo track A): trường Gaussian tách ra `_truong_gauss` để
    memo theo (h, w, seed); `sigma` CỐ Ý ngoài khoá — kéo thanh làm mịn đổi sigma từng khung
    nhưng trường thì không. Chứng minh trùng bit ở docstring `_truong_gauss`.

    KHỚP HẠT VÙNG VÁ (ĐỢT 6 · V3, Đại ca duyệt 24/08/2026): `khop_hat=True` là nhánh dành cho
    các chỗ VÁ (LaMa · blemish · wrinkle · healing) — chỗ vá ra TRƠN hơn da quanh vì phép vá
    làm mất hạt phim. Khi bật, `sigma` truyền vào BỊ BỎ QUA: lượng rắc do `_hat_thieu_vung_va`
    tự đo từ chính ảnh (chỉ phần THIẾU so với vành lân cận — xem docstring đó, kể cả vì sao
    vùng đã đủ hạt nhận đúng 0). Mặc định TẮT; khi TẮT hàm đi NGUYÊN đường cũ từng lệnh —
    trùng bit tuyệt đối (bất biến A1), chứng minh lại 25/08/2026: 128/128 ca so công thức
    `Generator.normal` gốc + sha256 8/8 ảnh demo render @1600. Call-site tự chọn bật; việc
    nối vào blemish/wrinkle/LaMa nằm ở vùng file của mũi khác (V4) — hàng kiểm:
    `tests/test_grain_match.py`.
    """
    if khop_hat:
        if mask is None:
            return img      # khớp hạt là phép đo QUANH một vùng vá — không mask thì không có vùng
        sigma = _hat_thieu_vung_va(img, mask)
    if sigma <= 0:
        return img
    h, w = img.shape[:2]
    z = _truong_gauss(h, w, seed)
    # Nhân sigma ở FLOAT64 rồi mới ép float32 — đúng thứ tự phép của `rng.normal(0, sigma)`
    # cũ; xem chứng minh trùng bit ở `_truong_gauss`.
    n = (z * float(sigma)).astype(np.float32)[..., None]
    if mask is not None:
        n = n * (mask[..., None] if mask.ndim == 2 else mask)
    return np.clip(img + n, 0, 1)


def norm(v: float) -> float:
    """
    Giá trị slider 0..100 → 0..1, có kẹp biên. KHÔNG HỮU HẠN → 0.0 (tức "về mặc định").

    Dòng NaN không phải phòng xa: `np.clip(NaN) = NaN`, nên trước bản vá này một preset hỏng
    mang `detail: NaN` đi xuyên qua mọi cổng kẹp và ra tận ảnh — đo được 1.267.200/1.279.200
    pixel NaN trên ảnh thật (sharpen), và một ca khác NÉM ValueError giết nguyên lượt render
    (grading, `int(NaN)`). Preset là JSON đến từ file người dùng chép tay được, và `json.loads`
    của Python CHẤP NHẬN literal `NaN` — đường vào là có thật. Coi NaN như "chưa kéo" là cách
    xử lý duy nhất không đổi hành vi của bất kỳ giá trị hợp lệ nào.
    """
    v = float(v)
    if not np.isfinite(v):
        return 0.0
    return float(np.clip(v, 0.0, 100.0)) / 100.0


def bipolar(v: float) -> float:
    """Giá trị slider -100..100 → -1..1, có kẹp biên. KHÔNG HỮU HẠN → 0.0 — xem `norm`."""
    v = float(v)
    if not np.isfinite(v):
        return 0.0
    return float(np.clip(v, -100.0, 100.0)) / 100.0
