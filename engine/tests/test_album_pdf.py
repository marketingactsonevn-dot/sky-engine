"""
Bộ kiểm PDF ALBUM — `retouch/albumpdf.py` (mục 9, phiên 3).

=================================================================================================
SÁU THỨ ĐƯỢC CANH, VÀ CẢ SÁU ĐỀU CHỈ LỘ RA Ở NHÀ IN NẾU KHÔNG CÓ MÁY CANH
=================================================================================================
    gate 1  SỐ TRANG trong PDF đúng bằng số file đưa vào — không thiếu, không nhân đôi
    gate 2  KHỔ TRANG (mm) đúng tới 0,1 mm cho cả ba khổ 20×30 · 30×30 · 30×45 kể cả tràn lề
    gate 3  DPI khai trong PDF đúng 300 (MediaBox = px × 72 / dpi), đo lại từ chính file
    gate 4  CHẤT LƯỢNG: trang 19,5 MP không được rơi xuống mức «nén cho web». Đo bằng BYTE —
            mặc định Pillow ghi ~0,6 MB/trang và in ra bệt; q95/4:4:4 phải nặng hơn hẳn.
    gate 5  DẤU CẮT XÉN: trang PDF rộng thêm đúng 2×leMm, và nét cắt nằm NGOÀI vùng tràn lề
            (vẽ đè lên ảnh là in xong vẫn còn mực trên thành phẩm — không sửa được)
    gate 6  HỎNG SỚM: thiếu file · lệch khổ giữa các trang · đường dẫn tương đối · khổ mm không
            khớp px ⇒ `AlbumPdfError` TRƯỚC khi ghi một byte, và không để lại file `.part`

Đối chứng âm: bộ này chạy 0 phép thử thì chính nó đã hỏng → đỏ (luật mẫu-số-0 của repo).

Chạy:  engine/.venv/bin/python tests/test_album_pdf.py
       engine/.venv/bin/python -m pytest engine/tests/test_album_pdf.py -q
"""
from __future__ import annotations

import re
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from retouch import albumpdf  # noqa: E402

_SO = [0]
_HONG = [0]


def ok(dieu: bool, ten: str, chi_tiet: str = "") -> None:
    """
    Ghi một phép thử. CHẠY TAY thì gom hết rồi tổng kết; CHẠY DƯỚI PYTEST thì `assert` ngay.

    Hai chế độ vì hai mục đích khác nhau, và cái thứ hai là bắt buộc: một `ok()` chỉ in ✗ mà không
    ném thì dưới pytest cả file này LUÔN XANH — một bộ kiểm không thể trượt tệ hơn không có bộ
    kiểm nào (luật lưới kiểm, đầu `tests/test_bat_bien_du_an.py`).
    """
    _SO[0] += 1
    dau = "✓" if dieu else "✗"
    if not dieu:
        _HONG[0] += 1
    print(f"  {dau} {ten}" + (f" — {chi_tiet}" if chi_tiet else ""))
    if not dieu and "pytest" in sys.modules:
        raise AssertionError(f"{ten}{f' — {chi_tiet}' if chi_tiet else ''}")


# ── đồ nghề ────────────────────────────────────────────────────────────────────────────────────


def _trang_gia(path: Path, w: int, h: int, seed: int) -> None:
    """
    Một «trang» giả có CHI TIẾT THẬT, không phải một mảng phẳng.

    Ảnh phẳng nén xuống vài KB ở mọi mức quality, nên gate 4 (đo byte để bắt việc hạ chất lượng)
    sẽ không thể trượt. Nhiễu + dốc màu cho một tấm nén giống ảnh thật.
    """
    rng = np.random.default_rng(seed)
    doc = np.linspace(0, 255, h, dtype=np.float32)[:, None]
    ngang = np.linspace(0, 255, w, dtype=np.float32)[None, :]
    nen = (doc * 0.5 + ngang * 0.5)
    a = np.stack([nen, nen * 0.8 + 30, 255 - nen], axis=-1)
    a += rng.normal(0, 18, a.shape)
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(
        path, "JPEG", quality=95, subsampling=0
    )


def _mediabox(pdf: Path) -> list[tuple[float, float]]:
    """
    Khổ (point) của những trang CÒN SỐNG trong PDF, theo đúng thứ tự `/Kids`.

    CỐ Ý KHÔNG dùng một thư viện đọc PDF: đây là BÊN THỨ BA đi kiểm Pillow, và bên thứ ba mà gọi
    lại chính thư viện bị kiểm thì không kiểm gì cả. PDF là chữ ASCII trần, đọc bằng regex là đủ
    và là độc lập thật.

    KHÔNG ĐƯỢC đếm mọi `/MediaBox` trong file — đo được: ghi kiểu `append` là INCREMENTAL UPDATE,
    mỗi lượt nối trang ghi lại cây trang nên các object CŨ vẫn nằm trong byte stream dù không còn
    ai trỏ tới (8 trang ⇒ 36 `/MediaBox` trên đĩa, `/Count` cuối vẫn là 8). Sự thật nằm ở bản ghi
    CUỐI CÙNG của từng object mà `/Kids` cuối cùng gọi tên.
    """
    raw = pdf.read_bytes()
    kids = re.findall(rb"/Kids\s*\[([^\]]*)\]", raw)
    if not kids:
        return []
    refs = re.findall(rb"(\d+)\s+\d+\s+R", kids[-1])
    ra: list[tuple[float, float]] = []
    for ref in refs:
        # Bản ghi CUỐI của object này — incremental update ghi đè bằng cách ghi thêm ở cuối file.
        khoi = re.findall(rb"(?:^|[\r\n])" + re.escape(ref) + rb"\s+\d+\s+obj(.*?)endobj", raw, re.S)
        if not khoi:
            continue
        m = re.search(
            rb"/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]", khoi[-1]
        )
        if m:
            ra.append((float(m.group(3)) - float(m.group(1)), float(m.group(4)) - float(m.group(2))))
    return ra


def _so_trang_thuc(pdf: Path) -> int:
    """`/Count` của cây trang, bản ghi cuối cùng — số trang mà một trình đọc PDF sẽ thấy."""
    raw = pdf.read_bytes()
    m = re.findall(rb"/Count\s+(\d+)", raw)
    return int(m[-1]) if m else -1


def _px(cm: float, dpi: int = 300) -> int:
    return int(round(cm / 2.54 * dpi))


def _album_px(rong_cm: float, cao_cm: float, trai: bool, tran_le_mm: float = 3.0) -> tuple[int, int]:
    """BẢN CHÉP TAY của `albumPx()` bên app — bên thứ ba, không import qua TypeScript được."""
    bleed = tran_le_mm * 2 / 10.0
    return _px(rong_cm * (2 if trai else 1) + bleed), _px(cao_cm + bleed)


def _mm(rong_cm: float, cao_cm: float, trai: bool, tran_le_mm: float = 3.0) -> tuple[float, float]:
    b = tran_le_mm * 2
    return rong_cm * (2 if trai else 1) * 10 + b, cao_cm * 10 + b


# ── gate 1 · 2 · 3 — số trang, khổ mm, DPI ─────────────────────────────────────────────────────


def test_so_trang_kho_va_dpi() -> None:
    print("gate 1·2·3 — số trang · khổ mm · DPI")
    with tempfile.TemporaryDirectory() as d:
        tmp = Path(d)
        for rong, cao, trai, nhan in (
            (20.0, 30.0, False, "20×30"),
            (30.0, 30.0, False, "30×30"),
            (30.0, 45.0, False, "30×45"),
            (20.0, 30.0, True, "20×30 trải hai trang"),
        ):
            w, h = _album_px(rong, cao, trai)
            mm = _mm(rong, cao, trai)
            # Ba trang thôi và ở khổ THU NHỎ 4 lần cho ba khổ đầu: gate này đo hình học, không đo
            # tốc độ; khổ thật để dành cho gate 4. Tỉ lệ px/mm giữ nguyên bằng cách chia cả dpi.
            sw, sh = w // 4, h // 4
            dpi = 75.0
            trang = []
            for i in range(3):
                p = tmp / f"{nhan}-{i}.jpg"
                _trang_gia(p, sw, sh, i)
                trang.append(str(p))
            out = tmp / f"{nhan}.pdf"
            ket = albumpdf.build_pdf(trang, mm, str(out), dpi=dpi)

            ok(ket["soTrang"] == 3, f"[{nhan}] báo 3 trang", str(ket["soTrang"]))
            ok(_so_trang_thuc(out) == 3, f"[{nhan}] cây trang PDF /Count = 3", str(_so_trang_thuc(out)))
            boxes = _mediabox(out)
            ok(len(boxes) == 3, f"[{nhan}] PDF có ĐÚNG 3 trang sống", str(len(boxes)))

            # point → mm (1 pt = 25,4/72 mm). Sai số cho phép 0,1 mm: `albumPx` làm tròn px.
            for i, (bw, bh) in enumerate(boxes):
                mw = bw * 25.4 / 72.0
                mh = bh * 25.4 / 72.0
                ok(
                    abs(mw - mm[0]) < 0.1 and abs(mh - mm[1]) < 0.1,
                    f"[{nhan}] trang {i + 1} khổ {mw:.2f}×{mh:.2f} mm ≈ {mm[0]}×{mm[1]}",
                )
            ok(abs(ket["dpi"] - dpi) < 0.5, f"[{nhan}] DPI khai lại đúng", f"{ket['dpi']}")


def test_dpi_300_kho_that() -> None:
    """Một trang ở ĐÚNG khổ in 30×45 + tràn lề: 3614×5386 px phải ra đúng 300 DPI."""
    print("gate 3b — khổ in thật 30×45 @300 DPI")
    with tempfile.TemporaryDirectory() as d:
        tmp = Path(d)
        w, h = _album_px(30, 45, False)
        ok((w, h) == (3614, 5386), "albumPx(30×45, tràn 3 mm) = 3614×5386", f"{w}×{h}")
        p = tmp / "t.jpg"
        _trang_gia(p, w, h, 7)
        out = tmp / "a.pdf"
        ket = albumpdf.build_pdf([str(p)], _mm(30, 45, False), str(out), dpi=300.0)
        ok(abs(ket["dpi"] - 300.0) < 0.5, "DPI = 300", f"{ket['dpi']}")
        bw, bh = _mediabox(out)[0]
        ok(
            abs(bw * 25.4 / 72.0 - 306.0) < 0.1 and abs(bh * 25.4 / 72.0 - 456.0) < 0.1,
            "trang PDF = 306 × 456 mm (30×45 cm + 2×3 mm tràn lề)",
            f"{bw * 25.4 / 72.0:.2f}×{bh * 25.4 / 72.0:.2f}",
        )


# ── gate 4 — chất lượng ────────────────────────────────────────────────────────────────────────


def test_chat_luong_khong_bi_ha() -> None:
    print("gate 4 — q95/4:4:4, KHÔNG rơi về mặc định Pillow")
    with tempfile.TemporaryDirectory() as d:
        tmp = Path(d)
        w, h = 1200, 1800
        p = tmp / "t.jpg"
        _trang_gia(p, w, h, 11)
        mm = (w / 300 * 25.4, h / 300 * 25.4)

        cua_ta = tmp / "ours.pdf"
        albumpdf.build_pdf([str(p)], mm, str(cua_ta), dpi=300.0)

        # Bản «mặc định Pillow» — chính đường code mà tính năng này KHÔNG được rơi vào.
        mac_dinh = tmp / "default.pdf"
        with Image.open(p) as im:
            im.convert("RGB").save(mac_dinh, "PDF", resolution=300.0)

        a = cua_ta.stat().st_size
        b = mac_dinh.stat().st_size
        ok(a > b * 1.5, "PDF của ta nặng hơn bản mặc định ≥1,5×", f"{a / 1e6:.2f} MB vs {b / 1e6:.2f} MB")
        ok(albumpdf.PDF_QUALITY == 95, "hằng PDF_QUALITY = 95", str(albumpdf.PDF_QUALITY))


# ── gate 5 — dấu cắt xén ───────────────────────────────────────────────────────────────────────


def test_dau_cat_xen() -> None:
    print("gate 5 — dấu cắt xén")
    with tempfile.TemporaryDirectory() as d:
        tmp = Path(d)
        rong, cao, tran_le, le = 20.0, 30.0, 3.0, 5.0
        w, h = _album_px(rong, cao, False, tran_le)
        sw, sh = w // 4, h // 4
        dpi = 75.0
        mm = _mm(rong, cao, False, tran_le)
        p = tmp / "t.jpg"
        _trang_gia(p, sw, sh, 3)
        out = tmp / "cat.pdf"
        ket = albumpdf.build_pdf(
            [str(p)], mm, str(out), dpi=dpi, dau_cat_mm=le, tran_le_mm=tran_le
        )
        ok(
            abs(ket["khoMm"]["w"] - (mm[0] + le * 2)) < 0.01
            and abs(ket["khoMm"]["h"] - (mm[1] + le * 2)) < 0.01,
            "khoMm trả về ĐÃ CỘNG dải dấu cắt",
            f"{ket['khoMm']['w']}×{ket['khoMm']['h']}",
        )
        bw, bh = _mediabox(out)[0]
        ok(
            abs(bw * 25.4 / 72.0 - (mm[0] + le * 2)) < 0.2,
            "MediaBox rộng thêm đúng 2×leMm",
            f"{bw * 25.4 / 72.0:.2f} mm",
        )

        # Nét cắt phải nằm NGOÀI vùng ảnh: dựng lại tấm đã đánh dấu và soi pixel.
        with Image.open(p) as im:
            le_px = int(round(le / 25.4 * (sw / (mm[0] / 25.4))))
            tran_px = int(round(tran_le / 25.4 * (sw / (mm[0] / 25.4))))
            marked = albumpdf._dat_dau_cat(im, le_px, tran_px, sw / (mm[0] / 25.4))
        arr = np.asarray(marked.convert("L"))
        ok(
            marked.size == (sw + le_px * 2, sh + le_px * 2),
            "tấm có dấu cắt rộng thêm đúng 2×le_px",
            f"{marked.size}",
        )
        # Dải trắng bên trái (ngoài ảnh) PHẢI có mực đen của dấu cắt…
        dai_trai = arr[:, : max(1, le_px // 2)]
        ok(int(dai_trai.min()) < 40, "có nét ĐEN trong dải trắng ngoài tràn lề", str(int(dai_trai.min())))
        # …và vùng THÀNH PHẨM (trong đường dao) phải KHÔNG có nét nào của ta vẽ vào.
        # So bằng chính pixel ảnh gốc: một nét vẽ đè sẽ làm hai mảng lệch nhau.
        with Image.open(p) as im:
            goc = np.asarray(im.convert("RGB"))
        trong = np.asarray(marked.convert("RGB"))[le_px : le_px + sh, le_px : le_px + sw]
        ok(np.array_equal(goc, trong), "vùng ẢNH không bị vẽ đè một pixel nào")


# ── gate 6 — hỏng sớm ──────────────────────────────────────────────────────────────────────────


def test_hong_som() -> None:
    print("gate 6 — hỏng SỚM, không để lại file cụt")
    with tempfile.TemporaryDirectory() as d:
        tmp = Path(d)
        p1 = tmp / "a.jpg"
        p2 = tmp / "b.jpg"
        _trang_gia(p1, 600, 900, 1)
        _trang_gia(p2, 600, 900, 2)
        mm = (600 / 300 * 25.4, 900 / 300 * 25.4)
        out = tmp / "x.pdf"

        def nem(fn, ten: str) -> None:
            try:
                fn()
            except albumpdf.AlbumPdfError as exc:
                ok(True, ten, str(exc)[:70])
            except Exception as exc:                              # noqa: BLE001
                ok(False, ten, f"ném sai loại: {type(exc).__name__}: {exc}")
            else:
                ok(False, ten, "KHÔNG ném — cửa này đang mở")

        nem(lambda: albumpdf.build_pdf([], mm, str(out), dpi=300.0), "danh sách rỗng")
        nem(
            lambda: albumpdf.build_pdf([str(tmp / "khong-co.jpg")], mm, str(out), dpi=300.0),
            "file trang không có trên đĩa",
        )
        nem(lambda: albumpdf.build_pdf(["a.jpg"], mm, str(out), dpi=300.0), "đường dẫn tương đối")
        nem(
            lambda: albumpdf.build_pdf([str(p1)], mm, "album.pdf", dpi=300.0),
            "'out' tương đối",
        )
        nem(
            lambda: albumpdf.build_pdf([str(p1)], mm, str(tmp / "x.jpeg"), dpi=300.0),
            "'out' không kết thúc .pdf",
        )
        nem(
            lambda: albumpdf.build_pdf([str(p1)], (100.0, 900 / 300 * 25.4), str(out), dpi=300.0),
            "khổ mm không khớp px (DPI thật khác 300)",
        )
        p3 = tmp / "c.jpg"
        _trang_gia(p3, 600, 800, 3)
        nem(
            lambda: albumpdf.build_pdf([str(p1), str(p3)], mm, str(out), dpi=300.0),
            "hai trang lệch khổ nhau",
        )
        ok(not out.exists(), "KHÔNG ghi ra file nào khi kiểm trượt")
        ok(
            not list(tmp.glob("*.part-*")),
            "KHÔNG để lại mảnh `.part`",
            ", ".join(x.name for x in tmp.glob("*.part-*")),
        )

        # Và đường HỢP LỆ vẫn phải chạy — nếu không thì mọi phép «ném» ở trên là vô nghĩa.
        ket = albumpdf.build_pdf([str(p1), str(p2)], mm, str(out), dpi=300.0)
        ok(out.is_file() and ket["soTrang"] == 2, "đường hợp lệ ghi được 2 trang", str(ket["bytes"]))


def main() -> int:
    for fn in (
        test_so_trang_kho_va_dpi,
        test_dpi_300_kho_that,
        test_chat_luong_khong_bi_ha,
        test_dau_cat_xen,
        test_hong_som,
    ):
        fn()
    print("=" * 72)
    if _SO[0] == 0:
        print("✗ không chạy phép thử nào — chính bộ kiểm này đã hỏng")
        return 1
    if _HONG[0]:
        print(f"✗ {_HONG[0]}/{_SO[0]} phép thử ĐỎ")
        return 1
    print(f"✓ PDF album: {_SO[0]} phép thử")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
