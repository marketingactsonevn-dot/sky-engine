#!/usr/bin/env python3
"""
CHUẨN HOÁ ẢNH CHO CLIP ẢNH FAST CUT (HM-AI-05) — `retouch/anh_clip.py` + route `/anh-clip`.

Canh năm lời hứa, mỗi lời một đối chứng:
  1. XOAY EXIF: JPEG lưu ngang 200×100 kèm thẻ orientation 6 ra bản DỌC 100×200 (đối chứng: cùng
     file không thẻ ra ngang).
  2. ICC → sRGB: `goc_p3.png` và `goc_srgb.png` (cùng nội dung, khác hồ sơ) ra gần trùng (max ≤ 4);
     đối chứng: giải mã THÔ bỏ ICC thì hai file lệch hẳn (max > 20) — tức bàn đo thấy được lệch.
  3. HẠ KHỔ, KHÔNG PHÓNG TO: 3000×2000 xin 1920 ra 1920×1280; 800×600 xin 1920 giữ 800×600.
  4. KHOÁ NỘI DUNG: gọi lại ⇒ `reused`, cùng đường; sửa file (mtime đổi) ⇒ khoá mới.
  5. ĐẦU VÀO SAI nói đúng loại lỗi: thiếu file · cạnh ngoài 256..4096 · file rác mang đuôi .jpg.
  5b. GIỜ CHỤP (HM-AI-06): JPEG mang `DateTimeOriginal` ⇒ `chup` nguyên văn, CẢ ở lượt dùng lại
     (bản PNG không mang EXIF — đối chứng: đọc EXIF của chính bản PNG ra rỗng); ảnh không EXIF ⇒ `None`.
  6. ROUTE `/anh-clip` thật (ThreadingHTTPServer trong tiến trình, thư mục config trỏ vào thư mục
     tạm): 200 + `dir`, 400 cho đuôi không phải ảnh, 404 cho file vắng, và `/health` khai cờ `anhClip`.

Chạy: engine/.venv/bin/python -m pytest tests/test_anh_clip.py
"""
from __future__ import annotations

import os
import sys
import tempfile
import time
from pathlib import Path

import cv2
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from retouch import anh_clip  # noqa: E402

ICC_DIR = ROOT / "bench" / "icc"


@pytest.fixture()
def td():
    with tempfile.TemporaryDirectory() as d:
        yield Path(d)


def _jpeg_exif(p: Path, orientation: int | None) -> None:
    from PIL import Image

    rgb = np.zeros((100, 200, 3), dtype=np.uint8)
    rgb[:, :100] = (230, 40, 40)                      # nửa trái đỏ để nhìn ra chiều
    im = Image.fromarray(rgb)
    if orientation is None:
        im.save(p, quality=95)
        return
    exif = Image.Exif()
    exif[274] = orientation
    im.save(p, quality=95, exif=exif.tobytes())


def test_xoay_exif(td: Path) -> None:
    co, khong = td / "co.jpg", td / "khong.jpg"
    _jpeg_exif(co, 6)
    _jpeg_exif(khong, None)
    a = anh_clip.chuan_hoa(co, 1920, td / "ra")
    b = anh_clip.chuan_hoa(khong, 1920, td / "ra")
    assert (a["width"], a["height"]) == (100, 200), a
    assert (b["width"], b["height"]) == (200, 100), b      # đối chứng: không thẻ ⇒ giữ ngang


def test_icc_ve_srgb(td: Path) -> None:
    p3 = anh_clip.chuan_hoa(ICC_DIR / "goc_p3.png", 1920, td / "ra")
    srgb = anh_clip.chuan_hoa(ICC_DIR / "goc_srgb.png", 1920, td / "ra")
    a = cv2.imread(p3["path"]).astype(np.int16)
    b = cv2.imread(srgb["path"]).astype(np.int16)
    assert np.abs(a - b).max() <= 4
    # Đối chứng dương: bỏ qua ICC (như ffmpeg) thì hai file lệch rõ — bàn đo không mù.
    tho_p3 = cv2.imdecode(np.fromfile(str(ICC_DIR / "goc_p3.png"), np.uint8), cv2.IMREAD_COLOR)
    tho_srgb = cv2.imdecode(np.fromfile(str(ICC_DIR / "goc_srgb.png"), np.uint8), cv2.IMREAD_COLOR)
    assert np.abs(tho_p3.astype(np.int16) - tho_srgb.astype(np.int16)).max() > 20


def test_ha_kho_khong_phong_to(td: Path) -> None:
    lon, nho = td / "lon.png", td / "nho.png"
    cv2.imwrite(str(lon), np.full((2000, 3000, 3), 128, np.uint8))
    cv2.imwrite(str(nho), np.full((600, 800, 3), 128, np.uint8))
    a = anh_clip.chuan_hoa(lon, 1920, td / "ra")
    b = anh_clip.chuan_hoa(nho, 1920, td / "ra")
    assert (a["width"], a["height"]) == (1920, 1280), a
    assert (b["width"], b["height"]) == (800, 600), b


def test_khoa_noi_dung(td: Path) -> None:
    p = td / "a.png"
    cv2.imwrite(str(p), np.full((400, 600, 3), 90, np.uint8))
    lan1 = anh_clip.chuan_hoa(p, 1920, td / "ra")
    lan2 = anh_clip.chuan_hoa(p, 1920, td / "ra")
    assert lan1["reused"] is False and lan2["reused"] is True
    assert lan1["path"] == lan2["path"]
    assert anh_clip.chuan_hoa(p, 1280, td / "ra")["path"] != lan1["path"]     # khác cạnh ⇒ khác khoá
    t = time.time() + 5
    os.utime(p, (t, t))
    assert anh_clip.chuan_hoa(p, 1920, td / "ra")["path"] != lan1["path"]     # file sửa ⇒ khoá mới


def test_gio_chup(td: Path) -> None:
    from PIL import Image

    from retouch import exif

    co = td / "co.jpg"
    ex = Image.Exif()
    ex[0x8769] = {0x9003: "2026:06:03 15:47:04"}      # ExifIFD › DateTimeOriginal
    Image.fromarray(np.full((120, 160, 3), 128, np.uint8)).save(co, quality=90, exif=ex.tobytes())
    lan1 = anh_clip.chuan_hoa(co, 1920, td / "ra")
    lan2 = anh_clip.chuan_hoa(co, 1920, td / "ra")
    assert lan1["chup"] == "2026:06:03 15:47:04"
    assert lan2["reused"] is True and lan2["chup"] == "2026:06:03 15:47:04"
    # Đối chứng: bản PNG đã chuẩn hoá KHÔNG mang EXIF — đọc từ nó là mất giờ chụp.
    assert exif.read(lan1["path"]).get("shot_at") is None
    khong = td / "khong.png"
    cv2.imwrite(str(khong), np.zeros((50, 50, 3), np.uint8))
    assert anh_clip.chuan_hoa(khong, 1920, td / "ra")["chup"] is None


def test_dau_vao_sai(td: Path) -> None:
    with pytest.raises(FileNotFoundError):
        anh_clip.chuan_hoa(td / "khong-co.jpg", 1920, td / "ra")
    p = td / "a.png"
    cv2.imwrite(str(p), np.zeros((10, 10, 3), np.uint8))
    with pytest.raises(ValueError):
        anh_clip.chuan_hoa(p, 100, td / "ra")
    rac = td / "rac.jpg"
    rac.write_bytes(b"khong phai anh")
    with pytest.raises(RuntimeError):
        anh_clip.chuan_hoa(rac, 1920, td / "ra")


def test_route_http(td: Path) -> None:
    import json
    import threading
    import urllib.error
    import urllib.request
    from http.server import ThreadingHTTPServer

    sys.path.insert(0, str(ROOT / "server"))
    from server import service

    cu = service._CONFIG_ROOT
    service._CONFIG_ROOT = td / "config"            # không ghi vào engine/config của kho
    (td / "config").mkdir()
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{httpd.server_address[1]}"

    def goi(body: dict) -> tuple[int, dict]:
        req = urllib.request.Request(f"{base}/anh-clip", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    try:
        anh = td / "a.png"
        cv2.imwrite(str(anh), np.full((600, 900, 3), 70, np.uint8))
        ma, kq = goi({"path": str(anh), "canh": 512})
        assert ma == 200 and (kq["width"], kq["height"]) == (512, 341), kq
        assert kq["dir"] == str(td / "config" / "anh-clip") and Path(kq["path"]).is_file(), kq
        assert goi({"path": str(td / "a.mp4")})[0] == 400
        assert goi({"path": str(td / "vang.jpg")})[0] == 404
        with urllib.request.urlopen(f"{base}/health", timeout=30) as r:
            assert "anhClip" in json.loads(r.read())["features"]
    finally:
        httpd.shutdown()
        httpd.server_close()
        service._CONFIG_ROOT = cu


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-q"]))
