# -*- coding: utf-8 -*-
"""
CHẶN RÒ THÔNG TIN MÁY ẢNH KHI GIAO KHÁCH — `settings.exifOut` (mũi X, 23/08/2026).

=================================================================================================
CHUYỆN NÀY BẮT ĐẦU TỪ MỘT PHÉP ĐO, KHÔNG PHẢI TỪ MỘT LO XA
=================================================================================================
Ảnh xuất của engine chở nguyên khối EXIF của ảnh gốc (bất biến X7). Đo trên `demo_train_13.JPG`
(Canon EOS R5m2, 45 MP), file xuất JPG 2048 px:

    khối EXIF trong file xuất       30 920 byte
    riêng MakerNote (0x927C)        29 698 byte  ← 96%
    trong MakerNote có chuỗi        b"UQ0211752"  = SỐ SERI THÂN MÁY
    trường EXIF chuẩn còn kèm       BodySerialNumber '155802403200'
                                    LensSerialNumber '6230001541'

Số seri là định danh DUY NHẤT của một thiết bị vật lý. Nó nối mọi tấm ảnh studio từng giao với
nhau và với studio; nó đi lên Facebook, vào Drive, sang Zalo cùng cái ảnh, và không thu về được.
Trên thumb gallery 213×320 thì khối ấy còn ÁT CẢ ẢNH: file 42 220 byte cho ~12 000 byte pixel.

=================================================================================================
TÁM CỬA ĐƯỢC CANH
=================================================================================================
    1  VẮNG `exifOut` ⇒ file xuất TRÙNG BIT đường cũ, và `copy` giữ nguyên VĂN khối EXIF gốc
    2  `sach` — hết MakerNote, hết mọi số seri, hết GPS; CÒN ngày chụp + đời máy/ống + ICC
    3  `strip` — đúng một thẻ Orientation=1, ICC vẫn còn
    4  PNG nghe `exifOut` y như JPG (đường Pillow, không phải đường chèn segment)
    5  Thumb 320 px nhẹ đi ≥ 60% khi đi `sach` — đây là nửa còn lại của lý do tính năng tồn tại
    6  Kênh THỪA KẾ mức của lô, và kênh khai riêng thì ĐÈ lô (gallery `sach` + In `copy` một lô)
    7  Giá trị lạ ⇒ `copy`, KHÔNG phải `strip`: gõ nhầm không được âm thầm xoá dữ liệu
    8  Ba mức của `service._EXIF_OUT_HOP_LE` khớp `exif.MUC_EXIF` — hai bản chép tay, một sự thật

Cửa 1 KHÔNG gọi `pipeline._exif_nguon` để dựng kỳ vọng: nó sẽ chỉ chứng minh engine bằng chính
engine. Bản dựng ở `_exif_ky_vong()` dưới đây là BÊN THỨ BA chép tay bằng Pillow trần — cùng
lối `_kho_ky_vong` của `test_kenh_xuat.py`, và một phép dọn lệch ở bất kỳ bản nào đều đỏ ở đây.

Đối chứng âm: bộ này chạy 0 case thì chính nó đã hỏng → đỏ.

Chạy:  engine/.venv/bin/python tests/test_exif_out.py       (~40 s)
"""
from __future__ import annotations

import hashlib
import shutil
import struct
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))

from retouch import exif as exif_mod              # noqa: E402
from retouch import pipeline                      # noqa: E402

DEMO = ROOT / "Demo" / "Ảnh Raw demo"
SRC_NAME = "demo_train_13.JPG"

#: Đủ nhỏ để cả bộ xong trong ~40 s, đủ lớn để pipeline chạy THẬT (face mesh, freq-sep). Khối
#: EXIF thì không phụ thuộc khổ ảnh một byte nào — đó chính là điều tệ nhất về nó.
CANH_DAI = 1200

#: Ba chuỗi ĐỌC ĐƯỢC BẰNG MẮT trong file gốc. Test soi CHUỖI THÔ trong byte của file xuất chứ
#: không soi qua Pillow: người nhặt được ảnh cũng sẽ soi bằng exiftool/`strings`, không bằng
#: một thư viện đã lọc hộ. Một khối EXIF «Pillow đọc ra không thấy» mà `strings` vẫn thấy thì
#: vẫn là rò.
SERI_THAN_MAY = b"UQ0211752"          # trong MakerNote của Canon
SERI_CHUAN = b"155802403200"          # BodySerialNumber (0xA431)
SERI_ONG = b"6230001541"              # LensSerialNumber (0xA435)
NGAY_CHUP = b"2026:07:09"             # DateTimeOriginal
DOI_MAY = b"Canon EOS R5m2"           # Model

PARAMS: dict[str, Any] = {
    "color": {"temperature": 8.0, "exposure": 0.15},
    "skin": {"freq_sep": 45.0},
}

_TMP: Path | None = None
_SRC: Path | None = None


def _tmp() -> Path:
    global _TMP
    if _TMP is None:
        _TMP = Path(tempfile.mkdtemp(prefix="exif-out-"))
    return _TMP


def _src() -> Path:
    """
    Ảnh nguồn = BẢN CHÉP NGUYÊN của file demo, không phải một bản đã thu nhỏ.

    Thu nhỏ bằng OpenCV rồi ghi lại là mất sạch EXIF — tức là mất chính cái đang được kiểm.
    Khổ file xuất do `maxLongEdge` lo, không do khổ nguồn.
    """
    global _SRC
    if _SRC is None:
        goc = DEMO / SRC_NAME
        if not goc.is_file():
            raise FileNotFoundError(f"Không có ảnh demo: {goc}")
        _SRC = _tmp() / "src.JPG"
        shutil.copy2(goc, _SRC)
    return _SRC


# =================================================================================================
# ĐỌC SEGMENT — bằng tay, vì thư viện đọc hộ là thư viện lọc hộ
# =================================================================================================

def _segments(raw: bytes) -> dict[int, list[bytes]]:
    """
    Mọi segment APPn của một JPEG → {marker: [payload…]}. Dừng ở SOS (sau đó là dữ liệu nén).

    Tự đi qua byte stream thay vì hỏi Pillow: `_ghi_file_xuat` CHÈN segment tay, nên thứ phải
    kiểm là đúng cái byte nằm trên đĩa.
    """
    ra: dict[int, list[bytes]] = {}
    i = 2
    while i + 4 <= len(raw) and raw[i] == 0xFF:
        m = raw[i + 1]
        if m in (0xD8, 0xD9) or 0xD0 <= m <= 0xD7:
            i += 2
            continue
        ln = struct.unpack_from(">H", raw, i + 2)[0]
        ra.setdefault(m, []).append(raw[i + 4:i + 2 + ln])
        if m == 0xDA:
            break
        i += 2 + ln
    return ra


def _khoi_exif(p: Path) -> bytes:
    """Payload APP1 EXIF của file JPG (kèm header `Exif\\0\\0`), hoặc `b""` nếu không có."""
    for pl in _segments(p.read_bytes()).get(0xE1, []):
        if pl.startswith(b"Exif\x00\x00"):
            return pl
    return b""


def _co_icc(p: Path) -> bool:
    if p.suffix.lower() == ".png":
        from PIL import Image
        with Image.open(p) as im:
            return bool(im.info.get("icc_profile"))
    return any(pl.startswith(b"ICC_PROFILE") for pl in _segments(p.read_bytes()).get(0xE2, []))


def _exif_ky_vong(src: Path, out_w: int, out_h: int) -> bytes:
    """
    BÊN THỨ BA của mức `copy` — chép tay phép dọn của `_exif_nguon` bằng Pillow trần.

    Ba phép, đúng như hợp đồng X7 đã ghi: Orientation về 1, và tag khổ (IFD0 256/257, ExifIFD
    40962/40963) bỏ đi khi lệch khổ file mới. Không có phép thứ tư — đó chính là điều cửa 1
    khẳng định: mức `copy` không đụng gì thêm vào khối EXIF của ảnh gốc.
    """
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    with Image.open(str(src)) as im:
        ex = im.getexif()
    ex[274] = 1
    for tag, muon in ((256, out_w), (257, out_h)):
        if tag in ex and int(ex[tag]) != muon:
            del ex[tag]
    ifd = ex.get_ifd(0x8769)
    for tag, muon in ((40962, out_w), (40963, out_h)):
        if tag in ifd and int(ifd[tag]) != muon:
            del ifd[tag]
    return ex.tobytes()


# =================================================================================================
# XUẤT
# =================================================================================================

def _xuat(nhan: str, *, muc: str | None = None, fmt: str = "jpg",
          kenh: list[dict[str, Any]] | None = None,
          canh: int | None = CANH_DAI) -> dict[str, Any]:
    out_dir = _tmp() / nhan
    st: dict[str, Any] = {"outputDir": str(out_dir), "format": fmt, "quality": 92}
    if canh is not None:
        st["maxLongEdge"] = canh
    if muc is not None:
        st["exifOut"] = muc
    if kenh is not None:
        st["kenh"] = kenh
        st["fastResize"] = True
    return pipeline.render_file(
        {"path": str(_src()), "params": dict(PARAMS), "outName": "ANH"}, st)


def _kenh(kid: str, thu_muc: str, canh: int, q: int,
          muc: str | None = None) -> dict[str, Any]:
    k: dict[str, Any] = {"id": kid, "thuMucCon": thu_muc, "maxLongEdge": canh, "tiLe": None,
                         "kieuVua": "cat", "mauVien": None, "format": "jpg", "quality": q,
                         "jpegChroma": None}
    if muc is not None:
        k["exifOut"] = muc
    return k


def _sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


# =================================================================================================
# CỬA 1 — VẮNG `exifOut` ⇒ TRÙNG BIT, VÀ `copy` LÀ CHÉP NGUYÊN VĂN
# =================================================================================================

def test_cua1_vang_thi_trung_bit_va_copy_nguyen_van() -> None:
    vang = Path(_xuat("c1-vang")["output"])
    copy = Path(_xuat("c1-copy", muc="copy")["output"])
    assert _sha(vang) == _sha(copy), (
        "vắng `exifOut` phải cho ra ĐÚNG file của `exifOut:'copy'` — bất biến «trùng bit» của "
        f"đường xuất thường vỡ: {_sha(vang)[:16]} ≠ {_sha(copy)[:16]}")

    raw = vang.read_bytes()
    for chuoi, ten in ((SERI_THAN_MAY, "seri thân máy trong MakerNote"),
                       (SERI_CHUAN, "BodySerialNumber"), (SERI_ONG, "LensSerialNumber")):
        assert chuoi in raw, (
            f"mức `copy` phải chép NGUYÊN VĂN EXIF gốc, nhưng {ten} đã biến mất — nếu đây là "
            "một cải tiến có chủ đích thì nó phải đi cùng một thước mới, không đi lén")

    # Khối EXIF trên đĩa == bản dựng của BÊN THỨ BA, tới từng byte.
    from PIL import Image
    with Image.open(vang) as im:
        w, h = im.size
    assert _khoi_exif(vang) == _exif_ky_vong(_src(), w, h), (
        "khối EXIF của mức `copy` lệch bản chép tay — hoặc `_exif_nguon` đã đổi phép dọn, "
        "hoặc bản chép tay ở test này đã cũ. Hai bên phải đi cùng nhau.")
    print(f"      copy: EXIF {len(_khoi_exif(vang)):,} byte · file {vang.stat().st_size:,} byte")


# =================================================================================================
# CỬA 2 — `sach` BỎ MAKERNOTE + SERI + GPS, GIỮ NGÀY CHỤP + ĐỜI MÁY + ICC
# =================================================================================================

def test_cua2_sach_het_seri_con_ngay_chup() -> None:
    from PIL import Image

    goc = Path(_xuat("c2-copy", muc="copy")["output"])
    p = Path(_xuat("c2-sach", muc="sach")["output"])
    raw = p.read_bytes()

    for chuoi, ten in ((SERI_THAN_MAY, "số seri thân máy (MakerNote)"),
                       (SERI_CHUAN, "BodySerialNumber"), (SERI_ONG, "LensSerialNumber")):
        assert chuoi not in raw, f"`sach` vẫn RÒ {ten} — đúng thứ mũi X sinh ra để chặn"

    with Image.open(p) as im:
        ex = im.getexif()
    assert 0x927C not in ex.get_ifd(0x8769), "MakerNote còn nguyên trong ExifIFD"
    assert 0x8825 not in ex, "con trỏ GPS còn trong IFD0 — vị trí chụp vẫn theo ảnh ra ngoài"
    assert 0xA431 not in ex.get_ifd(0x8769) and 0xA435 not in ex.get_ifd(0x8769), \
        "thẻ seri chuẩn còn trong ExifIFD"

    assert NGAY_CHUP in raw, "`sach` làm mất ngày chụp — nó phải giữ thứ HỮU ÍCH, không bỏ sạch"
    assert DOI_MAY in raw, "`sach` làm mất đời máy (Make/Model là thông tin chuẩn, không định danh)"
    assert _co_icc(p), "`sach` làm mất ICC — hồ sơ màu không bao giờ nằm trong diện bỏ"
    assert str(ex.get_ifd(0x8769).get(0x9003) or "").startswith("2026:07:09"), \
        "DateTimeOriginal không đọc lại được — khối EXIF đã lọc có thể đã hỏng hình"

    cu, moi = len(_khoi_exif(goc)), len(_khoi_exif(p))
    assert moi < cu / 10, f"EXIF `sach` ({moi}) phải nhỏ hơn 1/10 bản `copy` ({cu})"
    print(f"      sach: EXIF {cu:,} → {moi:,} byte ({100 - moi * 100 // cu}% nhẹ đi) · "
          f"file {goc.stat().st_size:,} → {p.stat().st_size:,}")


# =================================================================================================
# CỬA 3 — `strip` CHỈ CÒN ORIENTATION (+ ICC)
# =================================================================================================

def test_cua3_strip_chi_con_orientation() -> None:
    from PIL import Image

    p = Path(_xuat("c3-strip", muc="strip")["output"])
    raw = p.read_bytes()
    for chuoi in (SERI_THAN_MAY, SERI_CHUAN, SERI_ONG, NGAY_CHUP, DOI_MAY):
        assert chuoi not in raw, f"`strip` vẫn còn {chuoi!r}"
    with Image.open(p) as im:
        ex = im.getexif()
    assert dict(ex) == {0x0112: 1}, f"`strip` phải còn ĐÚNG Orientation=1, thấy: {dict(ex)}"
    assert _co_icc(p), "`strip` bỏ luôn ICC — sai: hồ sơ màu ở lại cả ở mức này"
    print(f"      strip: EXIF {len(_khoi_exif(p))} byte · file {p.stat().st_size:,} byte")


# =================================================================================================
# CỬA 4 — PNG NGHE CÙNG MỘT VAN
# =================================================================================================

def test_cua4_png_cung_nghe_exif_out() -> None:
    """
    PNG đi đường KHÁC HẲN JPG: Pillow `save(exif=…)` chứ không phải chèn segment tay. Một van
    chỉ nối vào một trong hai đường là một van người dùng tưởng đã đóng.
    """
    from PIL import Image

    copy_png = Path(_xuat("c4-copy", muc="copy", fmt="png")["output"])
    sach_png = Path(_xuat("c4-sach", muc="sach", fmt="png")["output"])
    assert SERI_THAN_MAY in copy_png.read_bytes(), "PNG `copy` mất MakerNote (đường PNG lệch JPG)"
    assert SERI_THAN_MAY not in sach_png.read_bytes(), "PNG `sach` vẫn rò seri thân máy"
    with Image.open(sach_png) as im:
        assert NGAY_CHUP.decode() in str(im.getexif().get_ifd(0x8769).get(0x9003) or ""), \
            "PNG `sach` mất ngày chụp"
        assert im.info.get("icc_profile"), "PNG `sach` mất ICC"
    print(f"      png: copy {copy_png.stat().st_size:,} → sach {sach_png.stat().st_size:,} byte")


# =================================================================================================
# CỬA 5+6 — THUMB NHẸ ĐI, VÀ KÊNH THỪA KẾ / ĐÈ ĐƯỢC MỨC CỦA LÔ
# =================================================================================================

def test_cua5_6_thumb_nhe_di_va_kenh_de_duoc_lo() -> None:
    """
    Một lô gallery THẬT: kênh xem 1600 + kênh lưới 320, chạy hai lần (lô `copy`, lô `sach`).
    Rồi một lô TRỘN: lô khai `sach`, riêng kênh In khai `copy` — đúng hình mà app gửi cho
    «Giao khách đủ bộ», nơi bốn kênh web đi sạch còn kênh In giữ nguyên thông số cho nhà in.
    """
    ra: dict[str, dict[str, Path]] = {}
    for nhan, muc in (("copy", "copy"), ("sach", "sach")):
        r = _xuat(f"c5-{nhan}", muc=muc, canh=1600,
                  kenh=[_kenh("xem", "anh", 1600, 80), _kenh("thumb", "thumb", 320, 70)])
        ra[nhan] = {e["kenh"]: Path(e["output"]) for e in r["kenhOutputs"]}

    for kid in ("xem", "thumb"):
        assert SERI_THAN_MAY in ra["copy"][kid].read_bytes(), f"kênh «{kid}» lô copy mất MakerNote"
        assert SERI_THAN_MAY not in ra["sach"][kid].read_bytes(), \
            f"kênh «{kid}» KHÔNG thừa kế mức `sach` của lô — nó vẫn rò seri máy"

    cu = ra["copy"]["thumb"].stat().st_size
    moi = ra["sach"]["thumb"].stat().st_size
    giam = 100 - moi * 100 // cu
    assert giam >= 60, (
        f"thumb 320 px chỉ nhẹ đi {giam}% khi đi `sach` (kỳ vọng ≥ 60%): {cu:,} → {moi:,} byte")
    print(f"      thumb 320: {cu:,} → {moi:,} byte (nhẹ đi {giam}%) · "
          f"xem 1600: {ra['copy']['xem'].stat().st_size:,} → "
          f"{ra['sach']['xem'].stat().st_size:,}")

    tron = _xuat("c6-tron", muc="sach", canh=2048,
                 kenh=[_kenh("web", "Web", 2048, 92), _kenh("in", "In", 2048, 100, muc="copy")])
    theo = {e["kenh"]: Path(e["output"]) for e in tron["kenhOutputs"]}
    assert SERI_THAN_MAY not in theo["web"].read_bytes(), "kênh Web không thừa kế `sach` của lô"
    assert SERI_THAN_MAY in theo["in"].read_bytes(), (
        "kênh In khai `exifOut:'copy'` mà vẫn bị lô ép về `sach` — kênh phải ĐÈ được lô, "
        "không thì «giao khách sạch, in giữ nguyên» là hai lượt xuất chứ không phải một")
    print(f"      trộn một lô: Web {theo['web'].stat().st_size:,} (sạch) · "
          f"In {theo['in'].stat().st_size:,} (nguyên văn)")


# =================================================================================================
# CỬA 7+8 — HÀM THUẦN VÀ HAI BẢN CHÉP TAY CỦA BA MỨC
# =================================================================================================

def test_cua7_gia_tri_la_ve_copy() -> None:
    for raw, muon in ((None, "copy"), ("", "copy"), ("clean", "copy"), ("STRIP", "strip"),
                      (" sach ", "sach"), (0, "copy"), (["sach"], "copy"),
                      ("copy", "copy"), ("sach", "sach"), ("strip", "strip")):
        assert exif_mod.chuan_muc(raw) == muon, f"chuan_muc({raw!r}) ≠ {muon!r}"
    # Danh sách trắng phải THẬT SỰ chặn: hai thẻ đắt nhất không được lọt vào diện giữ.
    assert 0x927C not in exif_mod.GIU_EXIF_IFD and 0xA431 not in exif_mod.GIU_EXIF_IFD \
        and 0xA435 not in exif_mod.GIU_EXIF_IFD, "MakerNote/seri lọt vào danh sách TRẮNG"
    assert 0x8825 not in exif_mod.GIU_IFD0, "GPS lọt vào danh sách trắng IFD0"
    assert 0x8769 in exif_mod.GIU_IFD0, "bỏ con trỏ ExifIFD là bỏ sạch thông số chụp"


def test_cua8_hai_ban_chep_tay_khop_nhau() -> None:
    """
    `service._EXIF_OUT_HOP_LE` chép tay `exif.MUC_EXIF` (service không import retouch — xem chú
    thích tại chỗ khai). Hai bản lệch nhau nghĩa là một mức app gửi lên bị 400 dù engine hiểu,
    hoặc lọt qua cửa kiểm dù engine không hiểu. Cả hai đều im lặng cho tới lúc muộn.
    """
    import ast
    import re

    # ĐỌC `service.py` NHƯ VĂN BẢN, không `import`: nạp module ấy kéo theo cả tầng HTTP và ba
    # module nạp kiểu top-level (`quyen_tcc`, `cors_policy`, `nhatky` — chỉ thấy được khi
    # `engine/server` nằm trên `sys.path`, như lúc serve.py chạy). Một bộ kiểm hằng số không được
    # đỏ vì một thứ nó không kiểm.
    src = (ROOT / "engine" / "server" / "service.py").read_text(encoding="utf-8")
    m = re.search(r"^_EXIF_OUT_HOP_LE\s*=\s*(\([^)]*\))", src, re.M)
    assert m, "không thấy `_EXIF_OUT_HOP_LE` trong service.py"
    assert tuple(ast.literal_eval(m.group(1))) == tuple(exif_mod.MUC_EXIF), (
        f"{m.group(1)} ≠ {exif_mod.MUC_EXIF}")
    # Cờ `/health.features`: app GIẤU công tắc khi vắng cờ, nên quên công bố cờ = tính năng
    # tồn tại trong engine mà không bao giờ với tới được từ giao diện.
    assert '"exifOut"' in src, "`/health.features` chưa công bố cờ 'exifOut'"


TESTS = [
    ("bất biến", "cua1_vang_trung_bit_copy_nguyen_van", test_cua1_vang_thi_trung_bit_va_copy_nguyen_van),
    ("rò rỉ", "cua2_sach_het_seri", test_cua2_sach_het_seri_con_ngay_chup),
    ("rò rỉ", "cua3_strip_chi_orientation", test_cua3_strip_chi_con_orientation),
    ("rò rỉ", "cua4_png_cung_nghe", test_cua4_png_cung_nghe_exif_out),
    ("kênh", "cua5_6_thumb_va_ke_thua", test_cua5_6_thumb_nhe_di_va_kenh_de_duoc_lo),
    ("hàm thuần", "cua7_gia_tri_la_ve_copy", test_cua7_gia_tri_la_ve_copy),
    ("hằng số", "cua8_hai_ban_chep_tay", test_cua8_hai_ban_chep_tay_khop_nhau),
]


def main() -> int:
    if not (DEMO / SRC_NAME).is_file():
        print(f"BỎ QUA: không có {DEMO / SRC_NAME}")
        return 0
    ok = True
    print(f"ảnh nguồn: {SRC_NAME} (Canon EOS R5m2) · cạnh dài xuất {CANH_DAI}")
    try:
        for group, name, fn in TESTS:
            t0 = time.time()
            try:
                fn()
                print(f"  ĐẠT  [{group}] {name}  ({time.time() - t0:.1f}s)")
            except Exception as exc:  # noqa: BLE001 — runner phải báo đủ mọi case
                ok = False
                print(f"  HỎNG [{group}] {name}: {type(exc).__name__}: {exc}")
    finally:
        if _TMP is not None:
            shutil.rmtree(_TMP, ignore_errors=True)
    print("=" * 72)
    print(("ĐẠT" if ok else "HỎNG") + f" {len(TESTS)} case · "
          f"{len({g for g, _, _ in TESTS})} nhóm")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
