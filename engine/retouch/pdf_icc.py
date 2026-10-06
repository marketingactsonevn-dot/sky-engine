"""
PDF GẮN HỒ SƠ ICC — trình ghi PDF nhỏ cho đường «Hồ sơ máy in» của Xuất album (W06, 25/09).

=================================================================================================
VÌ SAO TỰ GHI, KHÔNG DÙNG PILLOW HAY THÊM THƯ VIỆN
=================================================================================================
Trình ghi PDF của Pillow chỉ biết `/DeviceRGB` · `/DeviceCMYK` · `/DeviceGray`: nó không có chỗ nào để đặt
`/ICCBased` hay `/OutputIntents`. Đường cũ (24/09) vì thế ghi số CMYK/RGB của nhà in mà KHÔNG nói số ấy thuộc
hồ sơ nào — trình đọc tự đoán bằng hồ sơ mặc định của nó (Generic CMYK, sRGB…), và hồ sơ RGB rộng (ROMM,
Adobe RGB) hiện sai màu thấy rõ. pypdf trên máy dev nằm ở site-packages HỆ THỐNG, không nằm trong `.venv`
được gói vào bản cài; pikepdf/reportlab không có. Luật đợt này: KHÔNG dependency mới.

Một PDF ảnh-toàn-trang cần đúng bảy loại object — Catalog, Pages, Page, nội dung trang, ảnh, hồ sơ ICC, Info —
nên file này tự ghi chúng, thẳng xuống đĩa từng trang một (đỉnh RAM = một trang, như `albumpdf`), rồi ghi
bảng xref chuẩn (mục 20 byte) và trailer. Không incremental update: file sạch, một cây trang.

=================================================================================================
BA LỜI HỨA — MỖI LỜI CÓ PHÉP ĐO RIÊNG (`tests/test_album_icc.py`)
=================================================================================================
**1. MỖI ẢNH MANG CHÍNH HỒ SƠ NHÀ IN.** `/ColorSpace [/ICCBased n 0 R]`, dòng hồ sơ `/N 1|3|4` + `/Alternate`
   (trình đọc không hiểu ICC rơi về Device*), nội dung = NGUYÊN VĂN byte file `.icc/.icm` (nén Flate). Một dòng
   dùng chung cho mọi trang và cho ý định in — hồ sơ 3 MB không bị nhân 30 lần.
**2. Ý ĐỊNH IN CHỈ KHI HỒ SƠ LÀ HỒ SƠ MÁY IN.** Lớp thiết bị `prtr` ⇒ `/OutputIntents [<< /S /GTS_PDFX
   /OutputConditionIdentifier (Custom) /Info (<tên hồ sơ>) /DestOutputProfile n 0 R >>]` — mô tả điều kiện in
   cho RIP/trình preflight. Hồ sơ màn/không gian màu (Adobe RGB, ROMM…) KHÔNG phải điều kiện in ⇒ chỉ gắn ảnh.
   File KHÔNG khai `/GTS_PDFXVersion`: nó không tự nhận là PDF/X (không TrimBox, không kiểm font/trong suốt…).
**3. HÌNH HỌC TRÙNG ĐƯỜNG PILLOW.** `MediaBox = px × 72 / dpi` TỪNG TRỤC và nội dung `q w 0 0 h 0 0 cm /image Do Q`
   — y hệt `PdfImagePlugin`; ảnh là JPEG do chính Pillow mã hoá cùng `quality`/`subsampling`; CMYK giữ quy ước
   Adobe (JPEG đảo, `/Decode [1 0 1 0 1 0 1 0]`) như Pillow — đó là thứ mọi trình đọc đã quen.

Phiên bản PDF theo phiên bản hồ sơ (ISO 32000-1 bảng 67): ICC v2 ⇒ `%PDF-1.4` (đủ cho `/OutputIntents`);
ICC v4 ⇒ `%PDF-1.7`.

ĐIỀU KHÔNG HỨA: gắn đúng hồ sơ ≠ màu in được chứng nhận. Khớp tờ in thật vẫn là việc của nhà in (bản in thử).
"""
from __future__ import annotations

import hashlib
import io
import time
import zlib
from typing import Any, BinaryIO

from .albumpdf import AlbumPdfError

__all__ = ["PdfIcc", "jpeg_trang", "chuoi_pdf", "KENH_PDF", "PdfIccError"]


class PdfIccError(AlbumPdfError):
    """Lỗi ĐỌC ĐƯỢC — là một `AlbumPdfError`, nên route `/album/pdf` trả 400 kèm nguyên văn như mọi lỗi album khác."""


#: Hệ màu hồ sơ → (N, không gian thay thế, ProcSet ảnh, mode Pillow).
KENH_PDF: dict[str, tuple[int, str, str, str]] = {
    "RGB": (3, "DeviceRGB", "ImageC", "RGB"),
    "CMYK": (4, "DeviceCMYK", "ImageC", "CMYK"),
    "GRAY": (1, "DeviceGray", "ImageB", "L"),
}


def jpeg_trang(im: Any, quality: int, subsampling: int = 0) -> bytes:
    """Mã hoá JPEG y như `PdfImagePlugin` gọi `Image.SAVE["JPEG"]` (CMYK ⇒ quy ước Adobe đảo)."""
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=quality, subsampling=subsampling)
    return buf.getvalue()


def chuoi_pdf(s: str) -> bytes:
    """Chuỗi văn bản PDF: ASCII in được ⇒ literal (thoát `\\ ( )`); còn lại ⇒ hex UTF-16BE có BOM (§7.9.2.2)."""
    if all(0x20 <= ord(c) < 0x7F for c in s):
        return b"(" + s.encode("ascii").replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)") + b")"
    return b"<FEFF" + s.encode("utf-16-be").hex().upper().encode("ascii") + b">"


def _so(x: float) -> bytes:
    """Số thực PDF: 4 chữ số lẻ (1/10 000 pt ≈ 0,035 µm), bỏ số 0 thừa. PDF không nhận dạng mũ 1e-05."""
    s = f"{float(x):.4f}".rstrip("0").rstrip(".")
    return (s if s not in ("", "-0") else "0").encode("ascii")


class PdfIcc:
    """
    Ghi PDF nhiều trang, mỗi trang một ảnh JPEG toàn trang gắn `/ICCBased`. Dùng:

        with open(tam, "wb") as fp:
            g = PdfIcc(fp, ho_so_bytes, "CMYK", "Tên hồ sơ", y_dinh_in=True, tieu_de="Quyển")
            g.them_trang(jpeg, w_px, h_px, res_x, res_y)   # lặp
            g.dong()

    Số object cố định: 1 Catalog · 2 Pages · 3 hồ sơ ICC · 4 Info · từ 5 mỗi trang ba object (ảnh, nội dung, trang).
    Catalog/Pages ghi SAU CÙNG (khi đã biết mọi trang) — PDF cho phép object nằm bất cứ đâu, bảng xref chỉ đường.
    """

    CATALOG, PAGES, ICC, INFO = 1, 2, 3, 4

    def __init__(self, fp: BinaryIO, icc: bytes, kenh: str, mo_ta: str, *, y_dinh_in: bool,
                 tieu_de: str = "", producer: str = "SKY Engine") -> None:
        if kenh not in KENH_PDF:
            raise PdfIccError(f"hệ màu {kenh!r} không ghi được vào PDF")
        if len(icc) < 128 or icc[36:40] != b"acsp":
            raise PdfIccError("dữ liệu hồ sơ không phải ICC (thiếu chữ ký 'acsp')")
        self._fp = fp
        self._n = 0                       # số byte đã ghi = offset của byte kế tiếp
        self._off: dict[int, int] = {}
        self._trang: list[int] = []
        self._ke = 5
        self._kenh = kenh
        self._icc_md5 = hashlib.md5(icc).hexdigest()
        self.y_dinh_in = bool(y_dinh_in)
        self._mo_ta = mo_ta or "ICC"
        self._dong = False
        #: ICC v4 cần PDF 1.5+ (dùng 1.7 cho mọi v4.x); v2 đi với 1.4 — bản đầu tiên có `/OutputIntents`.
        self.phien_ban = "1.7" if icc[8] >= 4 else "1.4"
        self._ngay = time.strftime("D:%Y%m%d%H%M%SZ", time.gmtime()).encode("ascii")

        self._ghi(b"%PDF-" + self.phien_ban.encode("ascii") + b"\n%\xe2\xe3\xcf\xd3\n")
        n, alt, _ps, _m = KENH_PDF[kenh]
        nen = zlib.compress(icc, 9)
        self._obj(self.ICC, b"<< /N %d /Alternate /%s /Filter /FlateDecode /Length %d >>" % (n, alt.encode(), len(nen)),
                  nen)
        self._obj(self.INFO, b"<< /Title " + chuoi_pdf(tieu_de) + b" /Producer " + chuoi_pdf(producer)
                  + b" /CreationDate (" + self._ngay + b") /ModDate (" + self._ngay + b") >>")

    # ── ghi thấp ─────────────────────────────────────────────────────────────────────────────────
    def _ghi(self, b: bytes) -> None:
        self._fp.write(b)
        self._n += len(b)

    def _obj(self, so: int, dict_: bytes, stream: bytes | None = None) -> None:
        if so in self._off:
            raise PdfIccError(f"object {so} ghi hai lần")
        self._off[so] = self._n
        self._ghi(b"%d 0 obj\n" % so + dict_)
        if stream is not None:
            # Ba lượt ghi, KHÔNG nối chuỗi: nối là thêm một bản chép cỡ cả trang JPEG (chục MB) vào đỉnh RAM.
            self._ghi(b"\nstream\n")
            self._ghi(stream)
            self._ghi(b"\nendstream")
        self._ghi(b"\nendobj\n")

    # ── trang ────────────────────────────────────────────────────────────────────────────────────
    def them_trang(self, jpeg: bytes, w_px: int, h_px: int, res_x: float, res_y: float) -> None:
        if self._dong:
            raise PdfIccError("PDF đã đóng")
        if jpeg[:2] != b"\xff\xd8":
            raise PdfIccError("ảnh trang không phải JPEG")
        n, _alt, procset, _m = KENH_PDF[self._kenh]
        anh, nd, tr = self._ke, self._ke + 1, self._ke + 2
        self._ke += 3
        decode = b" /Decode [1 0 1 0 1 0 1 0]" if n == 4 else b""
        self._obj(anh, b"<< /Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace [/ICCBased %d 0 R]"
                  b" /BitsPerComponent 8 /Filter /DCTDecode%s /Length %d >>"
                  % (w_px, h_px, self.ICC, decode, len(jpeg)), jpeg)
        rong, cao = _so(w_px * 72.0 / res_x), _so(h_px * 72.0 / res_y)
        noi_dung = b"q " + rong + b" 0 0 " + cao + b" 0 0 cm /image Do Q\n"
        self._obj(nd, b"<< /Length %d >>" % len(noi_dung), noi_dung)
        self._obj(tr, b"<< /Type /Page /Parent %d 0 R /MediaBox [0 0 " % self.PAGES + rong + b" " + cao
                  + b"] /Resources << /ProcSet [/PDF /" + procset.encode() + b"] /XObject << /image %d 0 R >> >>"
                  b" /Contents %d 0 R >>" % (anh, nd))
        self._trang.append(tr)

    def dong(self) -> None:
        if self._dong:
            return
        if not self._trang:
            raise PdfIccError("PDF không có trang nào")
        kids = b" ".join(b"%d 0 R" % t for t in self._trang)
        self._obj(self.PAGES, b"<< /Type /Pages /Kids [" + kids + b"] /Count %d >>" % len(self._trang))
        y_dinh = b""
        if self.y_dinh_in:
            y_dinh = (b" /OutputIntents [<< /Type /OutputIntent /S /GTS_PDFX /OutputConditionIdentifier (Custom)"
                      b" /Info " + chuoi_pdf(self._mo_ta) + b" /DestOutputProfile %d 0 R >>]" % self.ICC)
        self._obj(self.CATALOG, b"<< /Type /Catalog /Pages %d 0 R" % self.PAGES + y_dinh + b" >>")

        so_obj = self._ke                  # /Size = số object lớn nhất + 1
        xref = self._n
        dong = [b"xref\n0 %d\n" % so_obj, b"0000000000 65535 f \n"]
        for i in range(1, so_obj):
            if i not in self._off:
                raise PdfIccError(f"object {i} chưa được ghi")
            dong.append(b"%010d 00000 n \n" % self._off[i])
        ma = hashlib.md5(self._icc_md5.encode() + self._ngay + b"%d" % len(self._trang)).hexdigest().encode()
        dong.append(b"trailer\n<< /Size %d /Root %d 0 R /Info %d 0 R /ID [<%s> <%s>] >>\nstartxref\n%d\n%%%%EOF\n"
                    % (so_obj, self.CATALOG, self.INFO, ma, ma, xref))
        self._ghi(b"".join(dong))
        self._dong = True
