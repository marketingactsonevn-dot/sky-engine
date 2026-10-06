"""
Đọc thông số chụp từ file ảnh.

VÌ SAO CẦN. Người chỉnh ảnh đọc EXIF để biết mình đang xử lý cái gì: ISO 1600 nghĩa là sẽ có
nhiễu và không nên đẩy Clarity; f/9 nghĩa là toàn bộ khuôn mặt nằm trong nét nên làm mịn quá tay
sẽ lộ ngay; ống 100mm macro nghĩa là lỗ chân lông thật sự phân giải được. Không có mấy con số đó
thì mọi quyết định đều là đoán.

VÌ SAO ĐỌC BẰNG PILLOW CHỨ KHÔNG PHẢI OpenCV. OpenCV không trả EXIF — `cv2.imdecode` ĐỌC thẻ
orientation để tự xoay ảnh rồi vứt phần còn lại đi. Pillow đã nằm sẵn trong danh sách phụ thuộc.

VÌ SAO KHÔNG DÙNG EXIF ĐỂ XOAY ẢNH. `core.imread` đã xử lý orientation qua `cv2.imdecode`. Xoay
thêm một lần nữa là ảnh quay 90°, mà face mesh vẫn tìm thấy mặt nên không có gì báo lỗi — đúng
cái bẫy repo này đã sập một lần. Ở đây thẻ orientation chỉ được TRẢ RA để hiển thị, không dùng.
"""
from __future__ import annotations

from fractions import Fraction
from pathlib import Path
from typing import Any

#: Thẻ ExifIFD — Pillow để phần lớn thông số chụp trong IFD con này, không nằm ở IFD gốc.
_EXIF_IFD = 0x8769

def _num(v: Any) -> float | None:
    """EXIF hay trả phân số hữu tỉ. Đổi về float, và nuốt mọi thứ không đổi được."""
    if v is None:
        return None
    try:
        if isinstance(v, Fraction):
            return float(v)
        if isinstance(v, tuple) and len(v) == 2 and v[1]:
            return float(v[0]) / float(v[1])
        return float(v)
    except (TypeError, ValueError, ZeroDivisionError):
        return None


def _shutter(seconds: float | None) -> str:
    """
    Tốc độ màn trập theo cách nhiếp ảnh viết, không theo cách máy tính lưu.

    EXIF lưu 0.008 giây; không ai đọc ra "0.008". Dưới 1 giây thì viết dạng phân số 1/N, trên
    thì viết số giây. `1/125s` là thứ nhìn phát biết ngay.
    """
    if not seconds or seconds <= 0:
        return ""
    if seconds >= 1.0:
        return f"{seconds:g}s"
    return f"1/{int(round(1.0 / seconds))}s"


#: Đuôi RAW dạng TIFF (IFD0 ở byte 8, ExifIFD qua con trỏ 0x8769) — Pillow đọc được KHỐI THẺ nhưng
#: không mở được chúng như một ẢNH (.ARW ném ngay ở `Image.open`, đo 24/09), nên đi thẳng vào thẻ.
_RAW_TIFF = frozenset({".cr2", ".nef", ".arw", ".dng"})

#: UUID hộp «Canon» trong `moov` của .CR3 (ISO-BMFF). Bên trong: CMT1 = IFD0 · CMT2 = ExifIFD ·
#: CMT3 = MakerNote · CMT4 = GPS, MỖI hộp là một khối TIFF đầy đủ (mở đầu `II*`). Bố cục theo tài
#: liệu định dạng công khai của Laurent Clévy (`github.com/lclevy/canon_cr3`), đối chiếu bằng cách
#: duyệt hộp trên `bench/raw/canon_m50.CR3` (24/09): moov › uuid(85c0b687…) › CMT1 @288 · CMT2 @680.
_CR3_UUID = bytes.fromhex("85c0b687820f11e08111f4ce462b6a48")

#: Trần cỡ một hộp CMTx đọc vào RAM. Hộp thật cỡ 0,4–5 KB (M50: 392/1064/5176 byte); file hỏng
#: khai cỡ 4 GB thì bỏ hộp đó chứ không `read()` 4 GB.
_TRAN_CMT = 1 << 20


def _hop_bmff(f: Any, dau: int, cuoi: int):
    """
    Duyệt các hộp ISO-BMFF nằm trong `[dau, cuoi)` của file `f`: yield `(loai, đầu ruột, cuối ruột)`.

    SEEK lại đầu hộp ở mỗi vòng, không tin vị trí con trỏ file: người gọi lồng hai ba vòng duyệt
    trên CÙNG một `f`, vòng trong đọc là con trỏ của vòng ngoài trôi đi. Hộp khai cỡ vô lý (nhỏ
    hơn header, tràn khỏi hộp cha) ⇒ DỪNG vòng đó — file hỏng thì không đoán tiếp.
    """
    import struct
    vt = dau
    while vt + 8 <= cuoi:
        f.seek(vt)
        hdr = f.read(16)
        if len(hdr) < 8:
            return
        co, loai = struct.unpack(">I4s", hdr[:8])
        dau_ruot = vt + 8
        if co == 1:                       # cỡ 64-bit ở 8 byte kế
            if len(hdr) < 16:
                return
            co = struct.unpack(">Q", hdr[8:16])[0]
            dau_ruot = vt + 16
        elif co == 0:                     # «tới hết cha»
            co = cuoi - vt
        if co < dau_ruot - vt or vt + co > cuoi:
            return
        yield loai, dau_ruot, vt + co
        vt += co


def _doc_cr3(path: str | Path) -> dict[bytes, bytes]:
    """Các hộp CMT1..CMT3 của một .CR3 (byte TIFF thô). Không thấy ⇒ `{}`. Chỉ đọc vài KB đầu file."""
    ra: dict[bytes, bytes] = {}
    with open(str(path), "rb") as f:
        f.seek(0, 2)
        cuoi = f.tell()
        for loai, a, b in _hop_bmff(f, 0, cuoi):
            if loai != b"moov":
                continue
            for loai2, a2, b2 in _hop_bmff(f, a, b):
                if loai2 != b"uuid":
                    continue
                f.seek(a2)
                if f.read(16) != _CR3_UUID:
                    continue
                for loai3, a3, b3 in _hop_bmff(f, a2 + 16, b2):
                    if loai3 in (b"CMT1", b"CMT2", b"CMT3") and b3 - a3 <= _TRAN_CMT:
                        f.seek(a3)
                        ra[loai3] = f.read(b3 - a3)
                return ra
    return ra


def _seri_than_may(sub: dict[int, Any], make: str, endian: str) -> str | None:
    """
    SỐ SERI THÂN MÁY — thứ duy nhất phân biệt HAI thân cùng đời (hai R5m2 của studio trùng hẳn
    Make + Model). Ba nguồn, theo thứ tự tin cậy:

      1. `BodySerialNumber` (0xA431, chuẩn EXIF 2.3) — mọi Canon đời mới (R5m2 JPEG, M50 CR3).
      2. MakerNote Canon thẻ 0x000C (LONG, nằm GỌN trong ô 12 byte — không cần độ dời) — thân
         Canon đời cũ không ghi 0xA431 (40D: 0xA431 vắng, 0x000C = 330110212).
      3. MakerNote Nikon (chữ «Nikon», byte 0, số phiên bản, rồi một TIFF nhúng từ byte 10) thẻ
         0x001D (D3S: '2007934').

    Sony mã hoá seri trong MakerNote ⇒ KHÔNG đọc (ARW A7 III: None). Chuỗi toàn số 0 (ống kính
    M50 ghi '0000000000') là «không có», không phải một seri.
    """
    import struct

    def sach(v: Any) -> str | None:
        s = str(v).replace("\x00", "").strip() if v is not None else ""
        return s if s.strip("0") else None

    s = sach(sub.get(0xA431))
    if s:
        return s
    mn = sub.get(0x927C)
    if not isinstance(mn, (bytes, bytearray)) or len(mn) < 14:
        return None
    hang = make.strip().lower()
    try:
        if hang.startswith("canon"):
            dau = "<" if endian in ("<", "II") else ">"
            n = struct.unpack(dau + "H", mn[:2])[0]
            for i in range(min(n, 512)):
                o = 2 + 12 * i
                if o + 12 > len(mn):
                    break
                tag, kieu, dem, gia_tri = struct.unpack(dau + "HHII", mn[o:o + 12])
                if tag == 0x000C and kieu == 4 and dem == 1:
                    return sach(gia_tri)
        elif hang.startswith("nikon") and bytes(mn[:6]) == b"Nikon\x00":
            from PIL import Image
            nk = Image.Exif()
            nk.load(bytes(mn[10:]))
            return sach(nk.get(0x001D))
    except Exception:                                          # noqa: BLE001
        return None
    return None


def read(path: str | Path) -> dict[str, Any]:
    """
    Thông số chụp của một file. Trả về dict RỖNG nếu không đọc được — không bao giờ ném.

    Ảnh không có EXIF là chuyện bình thường (file PNG xuất từ phần mềm thiết kế, ảnh đã qua
    chỉnh sửa và bị xoá metadata). Đó không phải lỗi, và nó không được phép chặn việc mở ảnh.

    RAW (HM-RT-26). Trước HM-RT-26 mọi file đi qua `Image.open` — ĐO trên bốn file máy thật
    ở `engine/bench/raw`: .CR3 (M50) và .ARW (A7 III) ra `{}` rỗng, .NEF/.CR2 ra `format: TIFF`.
    Máy chính của Boss là R5m2 chụp .CR3, tức luật EXIF → preset sẽ không khớp nổi một tấm RAW.
    Nay: .CR3 đọc các hộp CMT1/CMT2 của ISO-BMFF; .CR2/.NEF/.ARW/.DNG đọc thẳng khối TIFF
    (`Exif.load_from_fp`, không giải mã pixel); `format` là đuôi RAW thật. Ảnh thường giữ nguyên
    đường Pillow cũ — đo trên 84 ảnh Demo: 77 trùng từng trường, chỉ THÊM `serial` (`_seri_than_may`);
    7 ảnh khác đúng ở chỗ byte NUL đệm trong Make/Model/LensModel nay bị bỏ (xem `chu` bên dưới).
    """
    out: dict[str, Any] = {}
    duoi = Path(str(path)).suffix.lower()
    base_raw: dict[int, Any] = {}
    sub_raw: dict[int, Any] = {}
    endian = "<"
    try:
        from PIL import ExifTags, Image

        if duoi == ".cr3":
            cmt = _doc_cr3(path)          # file không mở được ⇒ ném ⇒ `{}` như ảnh thường
            out["format"] = "CR3"
            if b"CMT1" in cmt:
                e1 = Image.Exif()
                e1.load(cmt[b"CMT1"])
                base_raw = dict(e1.items())
                endian = e1.endian or endian
            if b"CMT2" in cmt:
                e2 = Image.Exif()
                e2.load(cmt[b"CMT2"])
                sub_raw = dict(e2.items())
            if not base_raw and not sub_raw:
                return out
        elif duoi in _RAW_TIFF:
            with open(str(path), "rb") as f:
                out["format"] = duoi[1:].upper()
                ex = Image.Exif()
                ex.load_from_fp(f)
                base_raw = dict(ex.items())
                endian = ex.endian or endian
                try:
                    sub_raw = dict(ex.get_ifd(_EXIF_IFD).items())
                except (KeyError, AttributeError, OSError, ValueError):
                    pass
            if not base_raw:
                return out
        else:
            with Image.open(str(path)) as im:
                fmt = (im.format or "").upper()
                # MPO là container JPEG có nhúng thêm khung (Canon R5m2 làm vậy mặc định). Đúng về
                # kỹ thuật, nhưng người chụp ảnh đọc "MPO" sẽ không hiểu — với họ đây là JPEG.
                out["format"] = "JPEG" if fmt == "MPO" else fmt
                base = im.getexif()
                if not base:
                    return out
                base_raw = dict(base.items())
                endian = getattr(base, "endian", None) or endian
                try:
                    sub_raw = dict(base.get_ifd(_EXIF_IFD).items())
                except (KeyError, AttributeError, OSError):
                    pass  # vài file có IFD gốc nhưng không có IFD con

        names = ExifTags.TAGS
        # IFD GỐC TRƯỚC, IFD CON SAU — `setdefault` chứ không phải gán đè. Thẻ nào có ở cả hai nơi
        # thì bản ở IFD gốc là bản máy ảnh ghi ra sau cùng; ghi đè bằng bản IFD con là lấy số cũ hơn.
        tags: dict[str, Any] = {names.get(k, k): v for k, v in base_raw.items()}
        for k, v in sub_raw.items():
            tags.setdefault(names.get(k, k), v)
    except Exception:
        # Pillow ném đủ loại lỗi trên file lạ hoặc hỏng. Không có thông số chụp thì thôi.
        return out

    def pick(*keys: str) -> Any:
        for k in keys:
            v = tags.get(k)
            if v is not None:
                return v
        return None

    def chu(x: Any) -> str:
        # Byte NUL đệm cuối chuỗi ASCII: 7/84 ảnh demo (24/09) ghi Make = "Canon\x00" ⇒ tên máy từng ra
        # "Canon\x00 Canon EOS R5m2\x00" — phép bỏ «hãng lặp» bên dưới trượt, luật `re:^…$` không khớp.
        return str(x).replace("\x00", "").strip()

    camera = " ".join(chu(x) for x in (pick("Make"), pick("Model")) if x and chu(x))
    # "Canon Canon EOS R5m2" — hãng thường lặp lại ở đầu tên máy. Bỏ phần lặp.
    if camera:
        parts = camera.split()
        if len(parts) > 1 and parts[0].lower() == parts[1].lower():
            camera = " ".join(parts[1:])
        out["camera"] = camera

    seri = _seri_than_may(sub_raw, str(pick("Make") or ""), endian)
    if seri:
        # Chỉ để KHỚP LUẬT (HM-RT-26 — hai thân cùng đời). Không bao giờ hiện lên ảnh xuất: đường xuất
        # đi `_exif_nguon`, không qua dict này; và `sessions/*.json` không lưu `analysis`.
        out["serial"] = seri

    lens = chu(pick("LensModel") or "")
    if lens:
        out["lens"] = lens

    focal = _num(pick("FocalLength"))
    if focal:
        out["focal_mm"] = round(focal, 1)
    f35 = _num(pick("FocalLengthIn35mmFilm"))
    if f35:
        out["focal_35mm"] = round(f35, 1)

    aperture = _num(pick("FNumber"))
    if aperture:
        out["aperture"] = round(aperture, 1)

    shutter = _num(pick("ExposureTime"))
    if shutter:
        out["shutter_s"] = shutter
        out["shutter"] = _shutter(shutter)

    iso = pick("ISOSpeedRatings", "PhotographicSensitivity")
    if isinstance(iso, (list, tuple)):
        iso = iso[0] if iso else None
    iso_n = _num(iso)
    if iso_n:
        out["iso"] = int(iso_n)

    shot = pick("DateTimeOriginal")
    if shot:
        out["shot_at"] = str(shot).strip()

    orient = _num(pick("Orientation"))
    if orient:
        # CHỈ để hiển thị. Xem ghi chú đầu file: xoay theo nó lần nữa là ảnh quay 90°.
        out["orientation"] = int(orient)

    return out


def summary(meta: dict[str, Any]) -> str:
    """
    Một dòng gọn cho thanh dưới histogram, theo đúng thứ tự dân chụp ảnh đọc.

    Trường thiếu thì BỎ HẲN chứ không hiện "ISO 0" hay "f/0.0" — một con số sai đọc ra là dữ
    liệu, còn chỗ trống đọc ra là "không có dữ liệu". Hai thứ khác nhau.
    """
    bits = []
    if meta.get("iso"):
        bits.append(f"ISO {meta['iso']}")
    if meta.get("focal_mm"):
        bits.append(f"{meta['focal_mm']:g}mm")
    if meta.get("aperture"):
        bits.append(f"f/{meta['aperture']:g}")
    if meta.get("shutter"):
        bits.append(meta["shutter"])
    return " · ".join(bits)


# =================================================================================================
# CHẶN RÒ THÔNG TIN MÁY ẢNH KHI GIAO KHÁCH — `settings.exifOut` (mũi X, 23/08/2026)
# =================================================================================================
# ĐO ĐƯỢC TRÊN ẢNH DEMO `demo_train_13.JPG` (Canon EOS R5m2, 45 MP), TRƯỚC KHI CÓ ĐOẠN NÀY:
#   khối EXIF ảnh xuất mang    30 944 byte
#   riêng MakerNote (0x927C)   29 698 byte  = 96%
#   và trong MakerNote đó có   b"UQ0211752" — SỐ SERI THÂN MÁY, đọc bằng exiftool là ra ngay,
#   cạnh nó là đời máy, firmware, số lần chụp, tình trạng pin, ống kính.
#   Trường EXIF chuẩn còn kèm  BodySerialNumber '155802403200' và LensSerialNumber '6230001541'.
# Trên một thumb gallery 213×320 (file 40 KB) thì metadata chiếm 76% dung lượng — một gallery
# 300 ảnh chở ~17 MB thuần rác, và khách tải nó bằng 3G.
#
# VÌ SAO CHUYỆN NÀY QUAN TRỌNG HƠN «DUNG LƯỢNG». Ảnh giao khách đi ra khỏi studio: lên Facebook,
# vào Drive, gửi qua Zalo, đăng lên web. Số seri thân máy là ĐỊNH DANH DUY NHẤT của một thiết bị
# vật lý — nó nối mọi tấm ảnh của studio với nhau, và nối chúng với studio. Đó là thứ không có
# lý do gì phải nằm trong file giao khách, và một khi đã ra ngoài thì không thu về được.
#
# BA MỨC, VÀ VÌ SAO ĐÚNG BA:
#   copy   nguyên văn EXIF ảnh gốc — HÀNH VI CŨ, và là MẶC ĐỊNH của đường xuất thường. Đường
#          ấy đã được nghiệm thu và có thước «xuất ảnh trùng bit» canh; đổi mặc định là đổi
#          từng byte của mọi file mọi người đang xuất, để chữa một chuyện họ chưa yêu cầu.
#   sach   giữ thứ HỮU ÍCH (ngày chụp, thông số phơi sáng, đời máy/ống, hồ sơ màu, bản quyền),
#          bỏ MakerNote + mọi số seri + GPS. Mặc định của GALLERY và các kênh mạng xã hội —
#          những đường mà ảnh chắc chắn rời khỏi tay studio.
#   strip  chỉ còn Orientation (và ICC do `_ghi_file_xuat` gắn riêng). Cho người muốn file
#          hoàn toàn câm.
#
# VÌ SAO `sach` LÀ DANH SÁCH TRẮNG CHỨ KHÔNG PHẢI DANH SÁCH ĐEN. Một danh sách đen phải kể tên
# mọi thứ rò rỉ — mà mỗi hãng máy lại nhét blob riêng của mình vào một thẻ khác nhau (PrintIM
# 0xC4A5 của Epson, XMP 0x02BC trong TIFF, ImageUniqueID 0xA420), và một hãng ra thẻ mới là
# một lỗ rò mới KHÔNG AI BIẾT. Danh sách trắng thì thẻ lạ mặc định bị bỏ: cái giá là thỉnh
# thoảng mất một thẻ vô hại, cái được là không bao giờ mất một thẻ nguy hiểm. Với một tính năng
# sinh ra để CHẶN RÒ, đó là chiều đúng để sai.

#: Ba mức hợp lệ của `settings["exifOut"]`. Thứ tự = mức độ giữ lại giảm dần.
MUC_EXIF: tuple[str, ...] = ("copy", "sach", "strip")
#: Mức khi settings không nói gì — GIỮ HÀNH VI CŨ, xem khối trên.
MUC_EXIF_MAC_DINH = "copy"

#: Thẻ IFD0 được GIỮ ở mức `sach`.
#: `Make`/`Model` ở lại: đời máy là thông tin chuẩn, không định danh một THIẾT BỊ cụ thể — thứ
#: định danh là số seri, và nó nằm trong danh sách bỏ. `Software` (0x0131) KHÔNG ở lại: trên
#: file Canon nó chở đúng chuỗi firmware, mà firmware + đời máy là một nửa của dấu vân thiết bị.
#: `Artist`/`Copyright` ở lại vì đó là thứ studio CỐ Ý đóng vào ảnh mình giao.
GIU_IFD0: frozenset[int] = frozenset({
    0x010F,  # Make
    0x0110,  # Model
    0x0112,  # Orientation — `_exif_nguon` đặt lại 1, xem chú thích ở đó
    0x011A,  # XResolution
    0x011B,  # YResolution
    0x0128,  # ResolutionUnit
    0x0132,  # DateTime
    0x013B,  # Artist
    0x0213,  # YCbCrPositioning
    0x8298,  # Copyright
    0x8769,  # con trỏ ExifIFD — bỏ nó là bỏ SẠCH thông số chụp
})

#: Thẻ ExifIFD (0x8769) được GIỮ ở mức `sach` — toàn bộ là «thông số chụp» theo nghĩa người
#: chụp ảnh dùng: phơi sáng, ống kính, cân bằng trắng, thời điểm, không gian màu.
#: KHÔNG có trong danh sách này, và đó là toàn bộ điểm của mũi X:
#:   0x927C MakerNote          — blob riêng của hãng, 96% khối EXIF, chở seri + firmware + pin
#:   0xA431 BodySerialNumber   — seri thân máy, chuẩn EXIF
#:   0xA435 LensSerialNumber   — seri ống kính
#:   0xA430 CameraOwnerName    — tên chủ máy; `Artist`/`Copyright` đã là chỗ đúng để khai tên
#:   0xA420 ImageUniqueID      — id duy nhất mỗi tấm, nối các tấm với nhau
#:   0xA005 con trỏ Interop    — chỉ chứa lời khai tương thích, và nó neo thêm một IFD nữa
#:   0x9286 UserComment        — 264 byte trên ảnh demo, nội dung do máy/phần mềm tự viết
#: (Cùng lẽ danh-sách-trắng: mọi thẻ hãng chưa biết tên cũng rơi ở đây.)
GIU_EXIF_IFD: frozenset[int] = frozenset({
    0x829A,  # ExposureTime
    0x829D,  # FNumber
    0x8822,  # ExposureProgram
    0x8827,  # ISOSpeedRatings
    0x8830,  # SensitivityType
    0x8832,  # RecommendedExposureIndex
    0x9000,  # ExifVersion
    0x9003,  # DateTimeOriginal
    0x9004,  # DateTimeDigitized
    0x9010,  # OffsetTime
    0x9011,  # OffsetTimeOriginal
    0x9012,  # OffsetTimeDigitized
    0x9101,  # ComponentsConfiguration
    0x9201,  # ShutterSpeedValue
    0x9202,  # ApertureValue
    0x9203,  # BrightnessValue
    0x9204,  # ExposureBiasValue
    0x9205,  # MaxApertureValue
    0x9207,  # MeteringMode
    0x9208,  # LightSource
    0x9209,  # Flash
    0x920A,  # FocalLength
    0x9290,  # SubsecTime
    0x9291,  # SubsecTimeOriginal
    0x9292,  # SubsecTimeDigitized
    0xA000,  # FlashPixVersion
    0xA001,  # ColorSpace
    0xA002,  # ExifImageWidth   — `_exif_nguon` xoá khi lệch khổ file mới
    0xA003,  # ExifImageHeight  — nt
    0xA20E,  # FocalPlaneXResolution
    0xA20F,  # FocalPlaneYResolution
    0xA210,  # FocalPlaneResolutionUnit
    0xA401,  # CustomRendered
    0xA402,  # ExposureMode
    0xA403,  # WhiteBalance
    0xA404,  # DigitalZoomRatio
    0xA405,  # FocalLengthIn35mmFilm
    0xA406,  # SceneCaptureType
    0xA407,  # GainControl
    0xA408,  # Contrast
    0xA409,  # Saturation
    0xA40A,  # Sharpness
    0xA40C,  # SubjectDistanceRange
    0xA432,  # LensSpecification
    0xA433,  # LensMake
    0xA434,  # LensModel
    0xA500,  # Gamma
})


def chuan_muc(raw: Any) -> str:
    """
    Quy `settings["exifOut"]` về một trong `MUC_EXIF`. Giá trị lạ ⇒ `copy`.

    VÌ SAO LẠ ⇒ `copy` chứ không phải `strip`: một chuỗi gõ nhầm không được phép âm thầm XOÁ
    dữ liệu của người dùng. Rơi về hành vi cũ thì hậu quả là «chưa chặn được rò» — thấy được
    bằng một lượt kiểm; rơi về `strip` thì hậu quả là «mất sạch ngày chụp của cả lô» và không
    ai biết cho tới lúc cần nó. Hai kiểu sai không cùng giá.
    """
    muc = str(raw or "").strip().lower()
    return muc if muc in MUC_EXIF else MUC_EXIF_MAC_DINH


def loc_sach(ex: Any) -> Any:
    """
    Lọc TẠI CHỖ một `PIL.Image.Exif` về mức `sach` theo hai danh sách trắng trên. Trả lại chính
    `ex` cho tiện xâu chuỗi.

    Sửa tại chỗ chứ không dựng một `Exif` mới: `Exif.tobytes()` chỉ tuần tự hoá được các IFD
    con mà chính nó đang giữ, nên chép tay sang một đối tượng mới là chép luôn phần đó — và
    một bản chép thiếu ở đây trông y hệt một bản lọc đúng.

    Thẻ GPS (0x8825) biến mất cùng nhịp: nó là một khoá của IFD0 và không có trong danh sách
    trắng, nên vòng đầu đã xoá con trỏ — không cần luật riêng.
    """
    for tag in [t for t in ex.keys() if t not in GIU_IFD0]:
        del ex[tag]
    if 0x8769 in ex:
        sub = ex.get_ifd(0x8769)
        for tag in [t for t in sub.keys() if t not in GIU_EXIF_IFD]:
            del sub[tag]
    return ex


def exif_toi_thieu() -> Any:
    """
    Khối EXIF của mức `strip`: ĐÚNG một thẻ Orientation = 1.

    Vì sao vẫn ghi ra một khối thay vì bỏ hẳn APP1 (vắng orientation cũng được hiểu là 1): ~30
    byte để KHAI THẲNG rằng ảnh này đứng đúng chiều. Engine đã nung phép xoay vào pixel lúc
    đọc, nên một phần mềm đọc EXIF nghiêm túc phải thấy 1 chứ không phải thấy «không nói gì».
    """
    from PIL import Image
    ex = Image.Exif()
    ex[0x0112] = 1
    return ex
