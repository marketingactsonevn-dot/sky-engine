# -*- coding: utf-8 -*-
"""
Kiểm tra nhúng EXIF + ICC vào file TIFF 16-bit xuất từ pipeline (`_chen_meta_tiff`, `_ghi_file_xuat`).

Chạy: engine/.venv/bin/python -m pytest tests/test_tiff_exif.py -q
"""
from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from PIL.TiffImagePlugin import IFDRational

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import pipeline  # noqa: E402

SERI_MAKER = b"UQ0211752"
SERI_BODY = b"155802403200"
SERI_LENS = b"6230001541"


def _tao_anh_nguon_co_exif(dst: Path) -> Path:
    """Tạo JPEG nguồn mang đầy đủ IFD0 + ExifIFD + MakerNote + serial + GPS."""
    rgb = np.zeros((48, 64, 3), dtype=np.uint8)
    rgb[..., 0] = 180
    rgb[..., 1] = 120
    rgb[..., 2] = 90
    im = Image.fromarray(rgb)
    ex = Image.Exif()
    ex[271] = "Canon"
    ex[272] = "Canon EOS R5m2"
    ex[274] = 6                                # Orientation != 1 để kiểm reset về 1
    ex[282] = IFDRational(300, 1)
    ex[283] = IFDRational(300, 1)
    ex[296] = 2
    ex[306] = "2026:07:09 12:34:56"
    ex[315] = "Studio SKY"
    ex[33432] = "Copyright SKY"
    sub = ex.get_ifd(0x8769)
    sub[33434] = IFDRational(1, 250)           # ExposureTime
    sub[33437] = IFDRational(28, 10)           # FNumber
    sub[34855] = 400                           # ISOSpeedRatings
    sub[36867] = "2026:07:09 12:34:56"         # DateTimeOriginal
    sub[37386] = IFDRational(85, 1)            # FocalLength
    sub[37500] = b"CANON_" + SERI_MAKER        # MakerNote
    sub[40962] = 64                            # ExifImageWidth (lệch khổ xuất để kiểm dọn)
    sub[40963] = 48
    sub[42033] = SERI_BODY.decode("ascii")     # BodySerialNumber
    sub[42036] = "RF85mm F1.2 L USM"           # LensModel
    sub[42037] = SERI_LENS.decode("ascii")     # LensSerialNumber
    gps = ex.get_ifd(0x8825)
    gps[0] = b"\x02\x03\x00\x00"
    gps[1] = "N"
    gps[2] = (IFDRational(10, 1), IFDRational(46, 1), IFDRational(36, 1))
    gps[3] = "E"
    gps[4] = (IFDRational(106, 1), IFDRational(42, 1), IFDRational(3, 1))
    im.save(dst, format="JPEG", quality=92, exif=ex.tobytes())
    return dst


def _payload_16bit() -> np.ndarray:
    """Ảnh BGR uint16 32×40 có > 1000 mức riêng để kiểm bảo toàn 16-bit nguyên từng bit."""
    y, x = np.mgrid[0:32, 0:40]
    b = ((y * 40 + x) * 51).astype(np.uint16)
    g = ((x * 32 + y) * 50 + 7).astype(np.uint16)
    r = (((x + y) * 900) % 65535).astype(np.uint16)
    return np.stack([b, g, r], axis=-1)


def test_tiff_exif_copy_sach_strip_va_pixel_16bit(tmp_path: Path) -> None:
    src = _tao_anh_nguon_co_exif(tmp_path / "src.jpg")
    payload = _payload_16bit()
    params = pipeline._params_ghi("tif", {})

    # 1. Mặc định (copy): đủ IFD0 + ExifIFD + GPS + ICC, Orientation=1, pixel 16-bit trùng từng bit
    out_copy = tmp_path / "out_copy.tif"
    assert pipeline._ghi_file_xuat(out_copy, payload, params, "tif", {}, src) is True
    raw_copy = out_copy.read_bytes()
    for s in (SERI_MAKER, SERI_BODY, SERI_LENS):
        assert s in raw_copy
    arr_copy = cv2.imread(str(out_copy), cv2.IMREAD_UNCHANGED)
    assert arr_copy is not None and arr_copy.dtype == np.uint16
    assert np.array_equal(arr_copy, payload)

    with Image.open(out_copy) as im:
        assert im.info.get("icc_profile")
        ex = im.getexif()
        assert ex.get(271) == "Canon"
        assert ex.get(272) == "Canon EOS R5m2"
        assert ex.get(274) == 1
        assert ex.get(315) == "Studio SKY"
        assert ex.get(33432) == "Copyright SKY"
        sub = ex.get_ifd(0x8769)
        assert sub.get(34855) == 400
        assert sub.get(36867) == "2026:07:09 12:34:56"
        assert sub.get(42036) == "RF85mm F1.2 L USM"
        assert 40962 not in sub and 40963 not in sub  # lệch 64×48 vs 40×32 đã dọn
        gps = ex.get_ifd(0x8825)
        assert gps.get(1) == "N" and gps.get(3) == "E"

    # 2. `sach`: hết MakerNote/seri/GPS (kể cả soi byte thô), còn Make/Model/ISO/Lens/Ngày + ICC
    out_sach = tmp_path / "out_sach.tif"
    assert pipeline._ghi_file_xuat(out_sach, payload, params, "tif", {"exifOut": "sach"}, src) is True
    raw_sach = out_sach.read_bytes()
    for s in (SERI_MAKER, SERI_BODY, SERI_LENS):
        assert s not in raw_sach
    arr_sach = cv2.imread(str(out_sach), cv2.IMREAD_UNCHANGED)
    assert np.array_equal(arr_sach, payload)

    with Image.open(out_sach) as im:
        assert im.info.get("icc_profile")
        ex = im.getexif()
        assert ex.get(271) == "Canon"
        assert ex.get(272) == "Canon EOS R5m2"
        assert ex.get(274) == 1
        assert ex.get(33432) == "Copyright SKY"
        sub = ex.get_ifd(0x8769)
        assert sub.get(34855) == 400
        assert sub.get(36867) == "2026:07:09 12:34:56"
        assert sub.get(42036) == "RF85mm F1.2 L USM"
        assert 37500 not in sub and 42033 not in sub and 42037 not in sub
        assert not ex.get_ifd(0x8825)

    # 3. `strip`: chỉ còn Orientation=1 + ICC, sạch mọi thông tin máy/ống/GPS
    out_strip = tmp_path / "out_strip.tif"
    assert pipeline._ghi_file_xuat(out_strip, payload, params, "tif", {"exifOut": "strip"}, src) is True
    raw_strip = out_strip.read_bytes()
    for s in (SERI_MAKER, SERI_BODY, SERI_LENS, b"Canon EOS R5m2"):
        assert s not in raw_strip
    with Image.open(out_strip) as im:
        assert im.info.get("icc_profile")
        ex = im.getexif()
        assert ex.get(274) == 1
        assert 271 not in ex and 272 not in ex
        assert not ex.get_ifd(0x8769)
        assert not ex.get_ifd(0x8825)

    # 4. `metadata=False`: không ICC, không EXIF
    out_no_meta = tmp_path / "out_nometa.tif"
    assert pipeline._ghi_file_xuat(out_no_meta, payload, params, "tif", {"metadata": False}, src) is True
    with Image.open(out_no_meta) as im:
        assert not im.info.get("icc_profile")
        ex = im.getexif()
        assert 271 not in ex and not ex.get_ifd(0x8769)

    # 5. Collage/canvas (`exif_src=None`): chỉ ICC, không EXIF
    out_canvas = tmp_path / "out_canvas.tif"
    assert pipeline._ghi_file_xuat(out_canvas, payload, params, "tif", {}, None) is True
    with Image.open(out_canvas) as im:
        assert im.info.get("icc_profile")
        ex = im.getexif()
        assert 271 not in ex and not ex.get_ifd(0x8769)

    # 6. Đối chứng độc lập bằng Apple ImageIO (`sips`) nếu có trên macOS
    if shutil.which("sips"):
        res = subprocess.run(
            ["sips", "-g", "format", "-g", "bitsPerSample", "-g", "make", "-g", "model", str(out_sach)],
            capture_output=True, text=True, check=False,
        )
        assert res.returncode == 0, res.stderr
        assert "format: tiff" in res.stdout
        assert "bitsPerSample: 16" in res.stdout
        assert "make: Canon" in res.stdout
        assert "model: Canon EOS R5m2" in res.stdout


def test_chen_icc_tiff_tuong_thich_nguoc() -> None:
    payload = _payload_16bit()
    ok, buf = cv2.imencode(".tif", payload, [cv2.IMWRITE_TIFF_COMPRESSION, 5])
    assert ok
    icc = pipeline._srgb_icc()
    assert icc
    out = pipeline._chen_icc_tiff(buf.tobytes(), icc)
    assert len(out) > len(buf.tobytes())
    arr = cv2.imdecode(np.frombuffer(out, np.uint8), cv2.IMREAD_UNCHANGED)
    assert np.array_equal(arr, payload)


if __name__ == "__main__":
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
