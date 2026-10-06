"""
GHÉP TRANG ALBUM THÀNH PDF NHIỀU TRANG (mục 9, phiên 3).

=================================================================================================
VÌ SAO PILLOW, KHÔNG THÊM MỘT THƯ VIỆN NÀO
=================================================================================================
Engine đã có Pillow 11.3.0 và nó ghi PDF nhiều trang được. Thêm reportlab/pypdf cho việc này là
thêm một wheel vào payload bản cài (đang 930 MB) và thêm một giấy phép vào sổ, đổi lấy một tính
năng Pillow đã làm đủ. Luật đợt này: KHÔNG dependency mới.

=================================================================================================
BA CHỖ ĐÃ ĐO VÀ QUYẾT ĐỊNH THEO SỐ ĐO
=================================================================================================

**1. MỞ LƯỜI TỪNG FILE, GHI NỐI ĐUÔI — không giữ 30 `Image` trong RAM.**
`Image.save(..., save_all=True, append_images=[...])` is the shortest path, but Pillow keeps the
decoded pixels inside the `Image` object for its whole lifetime (`im.im`). 30 pages of 30×45 at
300 DPI are 30 × 58 MB uint8 = **1.7 GB**. So this uses the PDF writer's `append=True`: each loop
opens ONE file, writes, closes and frees it. Peak RAM = exactly one page.
Cái giá — đã đo, và ghi ra đây để không ai đi «sửa» nhầm: mỗi lượt `append` là một INCREMENTAL
UPDATE của PDF, nên cây trang cũ vẫn nằm lại trong file dù không còn ai trỏ tới (8 trang ⇒ 36
object `/MediaBox` trên đĩa, `/Count` cuối vẫn đúng 8). Chúng là những dict vài trăm byte, KHÔNG
phải ảnh: đo 1..8 trang thấy dung lượng đi thẳng tuyến tính **1,85 MB/trang** và thời gian
0,03 → 0,18 s. Đổi lấy đỉnh RAM một trang thay vì 1,7 GB thì đó là món hời; trần `MAX_TRANG` giữ
phần đuôi bậc hai ấy trong vùng vô hại.

**2. `quality=95, subsampling=0` LÀ BẮT BUỘC, KHÔNG PHẢI TÙY CHỌN.**
Đo được: Pillow ghi một trang 19,5 MP xuống còn **0,6 MB** với mặc định — tức nó nén rất mạnh, và
in ra thì bệt ở vùng chuyển màu da. Trang JPG mà app đưa vào đây đã là q95/4:4:4; ghi lại ở mức
thấp hơn là ném đi chính thứ vừa render mười phút.

**3. `dpi=(x, y)` chứ không `resolution=` MỘT SỐ.**
`PdfImagePlugin` tính `MediaBox = px * 72 / resolution` cho TỪNG trục. Một con số chung nghĩa là
tin rằng px/mm của hai trục bằng nhau tuyệt đối — mà `albumPx` làm tròn từng cạnh riêng, nên
20×30 cm ra 2433×3614 px và hai trục lệch nhau ở chữ số thứ tư. Lệch đó biến thành **vài chục
micron** trên tờ giấy; không ai chết vì nó, nhưng khai đúng thì không tốn gì và phép nghiệm thu
đo mm mới khớp được tới 0,1 mm.

=================================================================================================
ĐIỀU FILE NÀY KHÔNG LÀM, VÀ PHẢI NÓI TRƯỚC
=================================================================================================
**Mặc định sRGB, không ICC nhúng.** Trình ghi PDF của Pillow mã hoá lại ảnh thành DCTDecode và KHÔNG
mang theo profile ICC nào (không `/ICCBased`, không `/OutputIntents`) — đường KHÔNG chọn hồ sơ vẫn là nó,
trùng byte như trước. HỒ SƠ ĐÍCH (HM-RT-35, W06): hộp Xuất album chọn được file `.icc/.icm` của nhà in ⇒
`ho_so` ở đây ⇒ mỗi trang CHUYỂN sRGB → hồ sơ ấy (`icc_dich.chuyen`, ý đồ + bù điểm đen người dùng chọn), rồi
(25/09) đi qua trình ghi riêng `pdf_icc.PdfIcc` thay cho Pillow: ảnh GẮN `/ICCBased` mang nguyên văn hồ sơ nhà
in, và hồ sơ lớp máy in (`prtr`) còn thành `/OutputIntents` GTS_PDFX. Hình học (MediaBox từng trục, lệnh vẽ,
JPEG q95 4:4:4, quy ước CMYK Adobe) chép đúng Pillow — xem đầu `pdf_icc.py`. Gắn hồ sơ không phải chứng nhận
màu in: khớp tờ in thật vẫn cần bản in thử của nhà in.
"""
from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw

from .ghi_ben import chot_file_ben

__all__ = ["build_pdf", "AlbumPdfError"]


class AlbumPdfError(ValueError):
    """Lỗi ĐỌC ĐƯỢC cho người dùng — service trả 400 kèm nguyên văn câu này."""


#: Trần số trang một quyển. 300 trang là gấp năm quyển album cưới dày nhất; quá đó gần như chắc
#: chắn là một cú gõ nhầm, và mỗi trang là một lượt đọc + mã hoá 19,5 MP.
MAX_TRANG = 300

#: Trần cạnh px của một trang — CHÉP đúng con số `_jobs_post` kiểm cho collage/canvas/kênh. Hai
#: trần khác nhau cho cùng khái niệm là hai con số sẽ lệch nhau.
MAX_CANH = 16384

#: Chất lượng JPEG trong PDF. Xem khối 2 ở đầu file.
PDF_QUALITY = 95

#: Bề dày nét dấu cắt, mm. 0,25 mm là nét mảnh tiêu chuẩn của bản in — đủ thấy để căn dao, đủ
#: mảnh để không ăn vào thành phẩm nếu dao lệch.
NET_DAU_CAT_MM = 0.25


def _mm_to_px(mm: float, dpi: float) -> int:
    return max(1, int(round(mm / 25.4 * dpi)))


def _kiem_trang(duong_dan: list[str]) -> list[tuple[Path, int, int]]:
    """
    Kiểm TOÀN BỘ danh sách trước khi ghi một byte nào.

    Hỏng SỚM, cùng luật với `_jobs_post`: một trang thiếu ở giữa quyển mà chỉ lộ ra sau khi đã ghi
    20 trang là để lại một file PDF cụt mang tên đủ — thứ người dùng nhặt đi gửi nhà in. Trả về
    khổ px từng trang để người gọi khỏi mở file lần thứ hai.
    """
    if not duong_dan:
        raise AlbumPdfError("'trang' rỗng — không có trang nào để ghép")
    if len(duong_dan) > MAX_TRANG:
        raise AlbumPdfError(f"{len(duong_dan)} trang, vượt trần {MAX_TRANG} của một quyển")

    ra: list[tuple[Path, int, int]] = []
    for i, raw in enumerate(duong_dan):
        s = str(raw or "").strip()
        if not s:
            raise AlbumPdfError(f"trang[{i}] rỗng")
        p = Path(s).expanduser()
        if not p.is_absolute():
            raise AlbumPdfError(f"trang[{i}] phải là đường dẫn tuyệt đối: {s}")
        if not p.is_file():
            raise AlbumPdfError(f"trang[{i}] không có trên đĩa: {p}")
        try:
            with Image.open(p) as im:      # chỉ đọc header, không giải mã pixel
                w, h = im.size
        except Exception as exc:           # noqa: BLE001
            raise AlbumPdfError(f"trang[{i}] không đọc được ảnh: {p} ({exc})") from exc
        if not (16 <= w <= MAX_CANH and 16 <= h <= MAX_CANH):
            raise AlbumPdfError(f"trang[{i}] khổ {w}×{h} ngoài khoảng 16..{MAX_CANH}")
        ra.append((p, w, h))

    # MỘT KHỔ CHO CẢ QUYỂN. `resolution` của PDF áp chung cho mọi trang, nên một trang lệch khổ
    # in ra sai kích thước mà không có gì báo — và «sai kích thước một trang giữa quyển» là loại
    # lỗi chỉ nhà in phát hiện được.
    w0, h0 = ra[0][1], ra[0][2]
    for i, (p, w, h) in enumerate(ra):
        if (w, h) != (w0, h0):
            raise AlbumPdfError(
                f"trang[{i}] khổ {w}×{h} khác trang[0] {w0}×{h0} — một quyển PDF chỉ có một khổ trang"
            )
    return ra


def _dat_dau_cat(im: Image.Image, le_px: int, tran_le_px: int, dpi: float) -> Image.Image:
    """
    Dán trang vào một tờ TRẮNG rộng hơn `le_px` mỗi mép rồi vẽ 8 nét dấu cắt.

    HÌNH HỌC — ba đường, đừng lẫn:
      · mép TỜ GIẤY  = mép ảnh mới (0 .. canvas)
      · mép TRÀN LỀ  = mép ảnh gốc (le_px .. le_px + w)      ← chỗ ảnh thật sự kết thúc
      · đường THÀNH PHẨM = tràn lề thụt vào `tran_le_px`      ← chỗ DAO XÉN đi

    Dấu cắt nằm NGOÀI vùng tràn lề (trong dải trắng), thẳng hàng với đường thành phẩm. Vẽ đè lên
    ảnh là in xong vẫn còn nét mực trên thành phẩm — lỗi không sửa được sau khi in.
    """
    w, h = im.size
    canvas_w, canvas_h = w + le_px * 2, h + le_px * 2
    tam = Image.new("RGB", (canvas_w, canvas_h), (255, 255, 255))
    tam.paste(im.convert("RGB") if im.mode != "RGB" else im, (le_px, le_px))

    d = ImageDraw.Draw(tam)
    net = max(1, _mm_to_px(NET_DAU_CAT_MM, dpi))
    # Nét dài bằng ~70% dải trắng, chừa một khoảng hở tới mép tràn lề để mắt phân biệt được
    # «đây là dấu căn dao», không phải «ảnh bị lem ra ngoài».
    dai = max(net * 4, int(le_px * 0.7))
    ho = max(net, int(le_px * 0.15))

    x0 = le_px + tran_le_px          # đường thành phẩm bên trái
    x1 = canvas_w - le_px - tran_le_px
    y0 = le_px + tran_le_px
    y1 = canvas_h - le_px - tran_le_px

    for x in (x0, x1):
        d.line([(x, ho), (x, ho + dai)], fill=(0, 0, 0), width=net)
        d.line([(x, canvas_h - ho - dai), (x, canvas_h - ho)], fill=(0, 0, 0), width=net)
    for y in (y0, y1):
        d.line([(ho, y), (ho + dai, y)], fill=(0, 0, 0), width=net)
        d.line([(canvas_w - ho - dai, y), (canvas_w - ho, y)], fill=(0, 0, 0), width=net)
    return tam


def build_pdf(
    trang: list[str],
    kho_mm: tuple[float, float],
    out: str,
    dpi: float = 300.0,
    dau_cat_mm: float = 0.0,
    tran_le_mm: float = 0.0,
    ho_so: Any = None,
    y_do: str = "relative",
    bpc: bool = True,
) -> dict[str, Any]:
    """
    Ghép các file ảnh trang thành MỘT PDF. Trả bản kê để app đối chiếu.

    `kho_mm` là khổ TỜ GIẤY của ảnh trang (đã gồm tràn lề) — engine KHÔNG tự suy từ px/dpi mà lấy
    con số app hứa rồi tính ngược `resolution` cho khớp: hai bên phải cùng một sự thật, và nếu
    px/mm không ra đúng `dpi` thì đó là một lỗi phải NÓI, không phải một sai số để làm ngơ.

    `dau_cat_mm > 0` ⇒ trang PDF rộng thêm `2 × dau_cat_mm` mỗi chiều (dải trắng chứa dấu cắt).
    Khổ trả về trong `khoMm` là khổ THẬT của trang PDF, kể cả dải đó.

    `ho_so` (`icc_dich.HoSoDich`, tuỳ chọn) ⇒ mỗi trang chuyển sRGB → hồ sơ đích (`y_do`, `bpc`) rồi ghi qua
    `pdf_icc` với ảnh gắn `/ICCBased` (+ `/OutputIntents` khi hồ sơ là lớp máy in). `None` ⇒ không đụng một byte
    của đường cũ (Pillow).
    """
    ds = _kiem_trang(trang)
    w_px, h_px = ds[0][1], ds[0][2]

    kw_mm, kh_mm = float(kho_mm[0]), float(kho_mm[1])
    if not (1.0 <= kw_mm <= 3000.0 and 1.0 <= kh_mm <= 3000.0):
        raise AlbumPdfError(f"khoMm {kw_mm}×{kh_mm} ngoài khoảng 1..3000 mm")
    if not (36.0 <= float(dpi) <= 1200.0):
        raise AlbumPdfError(f"dpi {dpi} ngoài khoảng 36..1200")

    # Độ phân giải THẬT của từng trục, suy từ px + mm app gửi. Xem khối 3 ở đầu file.
    res_x = w_px / (kw_mm / 25.4)
    res_y = h_px / (kh_mm / 25.4)
    for ten, r in (("ngang", res_x), ("dọc", res_y)):
        if abs(r - float(dpi)) > 1.0:
            raise AlbumPdfError(
                f"khổ trang không khớp: {w_px}×{h_px} px trên {kw_mm}×{kh_mm} mm ra "
                f"{r:.1f} DPI theo trục {ten}, không phải {dpi:.0f}"
            )

    dau = Path(str(out or "").strip()).expanduser()
    if not dau.is_absolute():
        raise AlbumPdfError("'out' phải là đường dẫn tuyệt đối")
    if dau.suffix.lower() != ".pdf":
        raise AlbumPdfError("'out' phải kết thúc bằng .pdf")
    try:
        dau.parent.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise AlbumPdfError(f"không tạo được thư mục {dau.parent}: {exc}") from exc

    le_px = _mm_to_px(dau_cat_mm, res_x) if dau_cat_mm > 0 else 0
    tran_px = _mm_to_px(tran_le_mm, res_x) if tran_le_mm > 0 else 0
    if le_px and tran_px * 2 >= min(w_px, h_px):
        raise AlbumPdfError("tràn lề lớn hơn cả trang — không đặt được dấu cắt")

    # GHI ATOMIC: `.part` CÙNG thư mục rồi đổi tên (bất biến §C-20) qua `chot_file_ben` — ép ruột
    # xuống đĩa trước đổi tên, ép thư mục sau (HM-KT-23). Mất điện giữa chừng để lại một file bỏ
    # đi, KHÔNG để lại một PDF cụt mang tên đủ — mà PDF cụt tên đủ chính là thứ người dùng nhặt
    # đi gửi nhà in.
    tam = dau.with_name(dau.name + f".part-{os.getpid()}")
    if tam.exists():
        tam.unlink()

    chung = {
        "dpi": (res_x, res_y),
        "quality": PDF_QUALITY,
        "subsampling": 0,
        "title": dau.stem,
    }
    y_dinh_in = False
    try:
        if ho_so is None:
            for i, (p, _w, _h) in enumerate(ds):
                with Image.open(p) as im:
                    tr = _dat_dau_cat(im, le_px, tran_px, res_x) if le_px else (
                        im.convert("RGB") if im.mode != "RGB" else im)
                    # `append=True` từ trang thứ hai — xem khối 1 ở đầu file (đỉnh RAM = một trang).
                    tr.save(tam, "PDF", append=(i > 0), **chung)
                    if tr is not im:
                        tr.close()
        else:
            # ĐƯỜNG GẮN HỒ SƠ (W06, 25/09) — `pdf_icc`: một file mở suốt lượt, mỗi trang ghi thẳng xuống đĩa rồi
            # đóng ảnh (đỉnh RAM vẫn = một trang). Ý định in chỉ cho hồ sơ LỚP MÁY IN — xem đầu `pdf_icc.py`.
            from .pdf_icc import PdfIcc, jpeg_trang

            y_dinh_in = ho_so.lop == "prtr"
            with open(tam, "wb") as fp:
                ghi = PdfIcc(fp, ho_so.du_lieu, ho_so.kenh, ho_so.ten, y_dinh_in=y_dinh_in, tieu_de=dau.stem)
                for p, _w, _h in ds:
                    with Image.open(p) as im:
                        tr = _dat_dau_cat(im, le_px, tran_px, res_x) if le_px else (
                            im.convert("RGB") if im.mode != "RGB" else im)
                        tr = _sang_ho_so(tr, im, ho_so, y_do, bpc)
                        ghi.them_trang(jpeg_trang(tr, PDF_QUALITY, 0), tr.width, tr.height, res_x, res_y)
                        tr.close()
                ghi.dong()
        chot_file_ben(tam, dau)
    except Exception:
        # Dọn mảnh vụn của CHÍNH lượt này, không quét theo mẫu tên (bài học audit 20/08).
        try:
            if tam.exists():
                tam.unlink()
        except OSError:
            pass
        raise

    ra_w = kw_mm + dau_cat_mm * 2
    ra_h = kh_mm + dau_cat_mm * 2
    return {
        "path": str(dau),
        "soTrang": len(ds),
        "khoMm": {"w": round(ra_w, 3), "h": round(ra_h, 3)},
        "dpi": round((res_x + res_y) / 2.0, 2),
        "bytes": dau.stat().st_size,
        "dauCatMm": float(dau_cat_mm),
        # `nhung`: hồ sơ nằm TRONG file (ảnh `/ICCBased`); `yDinhIn`: "GTS_PDFX" khi có `/OutputIntents`, `None` khi
        # hồ sơ không phải lớp máy in. Hai khoá thêm sau (25/09) — người đọc cũ bỏ qua được.
        "icc": (None if ho_so is None
                else {"ten": ho_so.ten, "kenh": ho_so.kenh, "yDo": y_do, "bpc": bool(bpc),
                      "nhung": True, "yDinhIn": "GTS_PDFX" if y_dinh_in else None}),
    }


def _sang_ho_so(tr: "Image.Image", goc: "Image.Image", ho_so: Any, y_do: str, bpc: bool) -> "Image.Image":
    """Trang sRGB → pixel hồ sơ đích (Pillow mode CMYK/RGB/L). Đóng ảnh trung gian nếu nó không phải ảnh gốc."""
    import numpy as np

    from . import icc_dich

    rgb = np.asarray(tr if tr.mode == "RGB" else tr.convert("RGB"), dtype=np.uint8)
    ra = icc_dich.chuyen(rgb, ho_so, y_do, bpc)
    mode = {"CMYK": "CMYK", "RGB": "RGB", "GRAY": "L"}[ho_so.kenh]
    moi = Image.frombytes(mode, (ra.shape[1], ra.shape[0]), np.ascontiguousarray(ra).tobytes())
    if tr is not goc:
        tr.close()
    return moi
