"""
Bộ kiểm ĐỌC EXIF CỦA RAW + SỐ SERI THÂN MÁY + ROUTE `/exif` (HM-RT-26 bước 0).
Gate `check:retouch:luat-exif` (phần engine).

=================================================================================================
LỖ ĐANG BỊT — ĐO TRƯỚC KHI SỬA (24/09, bốn file máy thật ở `engine/bench/raw`)
=================================================================================================
`exif.read` mở mọi file bằng `Image.open` của Pillow:

    canon_m50.CR3   {}                                  ← máy chính của Boss (R5m2) chụp .CR3
    sony_a7m3.ARW   {}
    nikon.NEF       {format: TIFF, camera, iso, …}      ← không seri
    canon40d.CR2    {format: TIFF, camera, iso, …}      ← không seri

⇒ luật «EXIF → preset» không khớp nổi một tấm RAW nào, và không phân biệt được HAI thân R5m2
(Make + Model trùng hẳn). Seri nằm ở `BodySerialNumber` 0xA431 hoặc trong MakerNote.

=================================================================================================
CÁC PHÉP
=================================================================================================
    R1  bốn RAW thật: đủ máy · ống · ISO · f · tốc · tiêu cự · ngày; `format` = đuôi RAW thật
    R2  seri thân máy: CR3 (0xA431) · CR2 (MakerNote Canon 0x000C) · NEF (MakerNote Nikon 0x001D) ·
        JPEG R5m2 (0xA431); ARW (Sony mã hoá) ⇒ vắng, KHÔNG đoán
    R3  IDENTITY ảnh thường: JPEG demo ra ĐÚNG từng trường như trước, chỉ THÊM `serial`; PNG/JPEG
        không EXIF ⇒ `{format}` như cũ; byte NUL đệm trong Make/Lens bị bỏ (7/84 ảnh demo)
    R4  file hỏng/cụt/giả đuôi/không tồn tại ⇒ không ném, không treo, không đọc hộp khổng lồ
    R5  route `POST /exif`: đúng thứ tự, file hỏng ⇒ `{}` tại chỗ (không hỏng cả lô), 400 cho body
        sai / đường tương đối / quá trần; `/health` khai cờ `exifLo`
    R6  giá: số ms mỗi tấm (in ra, không khẳng định — luật D.12: không khẳng định thời gian)

Đối chứng dương: chạy bộ này trên `exif.py` của commit trước ⇒ R1/R2 đỏ.
Thiếu file mẫu ⇒ ĐỎ kèm lệnh lấy (không bỏ qua im lặng — cùng luật `check:raw:giaima`).

Chạy:  engine/.venv/bin/python tests/test_exif_raw.py
       npm run check:retouch:luat-exif   (trong app/, chạy cả phần app)
"""
from __future__ import annotations

import json
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

ENGINE = Path(__file__).resolve().parents[1]
for _p in (str(ENGINE), str(ENGINE / "server")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from retouch import exif  # noqa: E402

RAW = ENGINE / "bench" / "raw"
LENH_LAY = "engine/.venv/bin/python engine/bench/lay_raw_mau.py"
DEMO_JPG = ENGINE.parent / "Demo" / "Ảnh Raw demo" / "demo_train_13.JPG"

#: Số THẬT đọc bằng tay 24/09 (Pillow thô trên từng hộp/IFD, đối chiếu exiftool-style) — bên thứ ba
#: so với `exif.read`, không phải engine chứng minh engine.
KY_VONG = {
    "canon_m50.CR3": {"format": "CR3", "camera": "Canon EOS M50", "serial": "632041002597",
                      "lens": "EF-M15-45mm f/3.5-6.3 IS STM", "focal_mm": 15.0, "aperture": 8.0,
                      "shutter": "1/640s", "iso": 100, "shot_at": "2018:03:30 14:38:06"},
    "sony_a7m3.ARW": {"format": "ARW", "camera": "SONY ILCE-7M3", "lens": "FE 16-35mm F2.8 GM",
                      "focal_mm": 32.0, "aperture": 4.0, "shutter": "1/50s", "iso": 400,
                      "shot_at": "2018:03:13 16:38:13"},
    "nikon.NEF": {"format": "NEF", "camera": "NIKON CORPORATION NIKON D3S", "serial": "2007934",
                  "focal_mm": 28.0, "aperture": 1.4, "shutter": "1/2s", "iso": 3200,
                  "shot_at": "2012:03:04 17:20:59"},
    "canon40d.CR2": {"format": "CR2", "camera": "Canon EOS 40D", "serial": "330110212",
                     "focal_mm": 17.0, "aperture": 4.0, "shutter": "1/200s", "iso": 100,
                     "shot_at": "2007:09:14 11:32:02"},
}


def _can_mau() -> None:
    thieu = [t for t in KY_VONG if not (RAW / t).is_file()]
    if thieu:
        pytest.fail(f"thiếu file RAW mẫu {thieu} — lấy bằng: {LENH_LAY}")


# ───────────────────────────────────────────────────────────────────────────────────── R1 · R2

@pytest.mark.parametrize("ten", sorted(KY_VONG))
def test_r1_raw_that_du_thong_so(ten):
    _can_mau()
    ra = exif.read(RAW / ten)
    for k, v in KY_VONG[ten].items():
        assert ra.get(k) == v, f"{ten}.{k}: {ra.get(k)!r} ≠ {v!r} (toàn bộ: {ra})"


def test_r2_seri_sony_khong_doan():
    _can_mau()
    assert "serial" not in exif.read(RAW / "sony_a7m3.ARW"), "Sony mã hoá seri — không được bịa"


def test_r2_seri_jpeg_r5m2():
    if not DEMO_JPG.is_file():
        pytest.fail(f"thiếu ảnh demo {DEMO_JPG}")
    assert exif.read(DEMO_JPG).get("serial") == "155802403200"


def test_r2_seri_toan_so_0_la_vang():
    assert exif._seri_than_may({0xA431: "0000000000"}, "Canon", "<") is None
    assert exif._seri_than_may({0xA431: " 12AB\x00 "}, "Canon", "<") == "12AB"
    assert exif._seri_than_may({}, "Canon", "<") is None
    # MakerNote Canon cụt giữa ô ⇒ không ném, không đọc lố
    assert exif._seri_than_may({0x927C: b"\x05\x00" + b"\x0c\x00\x04\x00" + b"\x01"}, "Canon", "<") is None


# ─────────────────────────────────────────────────────────────────────────────────────────── R3

def test_r3_identity_jpeg_demo():
    """Exactly the fields `read` returned BEFORE HM-RT-26, plus the new `serial`."""
    if not DEMO_JPG.is_file():
        pytest.fail(f"thiếu ảnh demo {DEMO_JPG}")
    assert exif.read(DEMO_JPG) == {
        "format": "JPEG", "camera": "Canon EOS R5m2", "serial": "155802403200",
        "lens": "RF100mm F2.8 L MACRO IS USM", "focal_mm": 100.0, "aperture": 9.0,
        "shutter_s": 0.008, "shutter": "1/125s", "iso": 1250, "shot_at": "2026:07:09 11:07:09",
        "orientation": 8,
    }


def test_r3_nul_dem_bi_bo():
    """7/84 ảnh demo ghi Make = "Canon\\x00": tên máy từng ra "Canon\\x00 Canon EOS R5m2\\x00"."""
    p = DEMO_JPG.parent / "demo_train_3.jpg.jpg"
    if not p.is_file():
        pytest.fail(f"thiếu ảnh demo {p}")
    ra = exif.read(p)
    assert ra.get("camera") == "Canon EOS R5m2", ra
    assert ra.get("lens") == "RF100mm F2.8 L MACRO IS USM", ra


def test_r3_anh_khong_exif(tmp_path):
    import cv2
    import numpy as np
    for duoi, fmt in ((".jpg", "JPEG"), (".png", "PNG")):
        p = tmp_path / f"trong{duoi}"
        cv2.imwrite(str(p), np.full((8, 8, 3), 90, np.uint8))
        assert exif.read(p) == {"format": fmt}


# ─────────────────────────────────────────────────────────────────────────────────────────── R4

def test_r4_file_hong_khong_nem(tmp_path):
    _can_mau()
    goc = (RAW / "canon_m50.CR3").read_bytes()[:300]            # cụt giữa hộp uuid
    ca = {
        "cut.cr3": goc,
        "rac.cr3": b"\x00" * 64,
        "rac.arw": b"II*\x00" + b"\xff" * 60,                      # IFD trỏ ra ngoài file
        "rac.nef": b"",
        # moov khai 4 GB bên trong một file 40 byte
        "khong_lo.cr3": b"\x00\x00\x00\x18ftypcrx \x00\x00\x00\x01crx isom" + b"\xff\xff\xff\xffmoov",
        # hộp CMT1 khai 2 MB — vượt trần, bỏ hộp chứ không đọc
        "cmt_to.cr3": (b"\x00\x00\x00\x18ftypcrx \x00\x00\x00\x01crx isom"
                       + (8 + 8 + 16 + 8).to_bytes(4, "big") + b"moov"
                       + (8 + 16 + 8).to_bytes(4, "big") + b"uuid" + exif._CR3_UUID
                       + (2 << 20).to_bytes(4, "big") + b"CMT1"),
    }
    for ten, byte in ca.items():
        p = tmp_path / ten
        p.write_bytes(byte)
        t = time.perf_counter()
        ra = exif.read(p)
        assert time.perf_counter() - t < 2.0, ten
        assert isinstance(ra, dict) and set(ra) <= {"format"}, f"{ten}: {ra}"
    assert exif.read(tmp_path / "khong_co.CR3") == {}
    assert exif.read(tmp_path / "khong_co.jpg") == {}


# ─────────────────────────────────────────────────────────────────────────────────────────── R5

@pytest.fixture(scope="module")
def may():
    import service
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    th = threading.Thread(target=httpd.serve_forever, daemon=True)
    th.start()
    yield f"http://127.0.0.1:{httpd.server_address[1]}"
    httpd.shutdown()
    httpd.server_close()


def _goi(may, method: str, path: str, body=None) -> tuple[int, dict]:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(may + path, data=data, method=method,
                                 headers={"Content-Type": "application/json"} if data else {})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def test_r5_route_exif(may, tmp_path):
    _can_mau()
    ds = [str(RAW / "canon_m50.CR3"), str(tmp_path / "mat.CR3"), str(RAW / "nikon.NEF")]
    ma, tl = _goi(may, "POST", "/exif", {"paths": ds})
    assert ma == 200, tl
    assert [it["path"] for it in tl["items"]] == ds
    assert tl["items"][0]["exif"]["serial"] == "632041002597"
    assert tl["items"][1]["exif"] == {}
    assert tl["items"][2]["exif"]["iso"] == 3200


def test_r5_route_tu_choi(may):
    import service
    assert _goi(may, "POST", "/exif", {"paths": "a"})[0] == 400
    assert _goi(may, "POST", "/exif", {"paths": [1]})[0] == 400
    assert _goi(may, "POST", "/exif", {})[0] == 400
    assert _goi(may, "POST", "/exif", {"paths": ["tuong/doi.jpg"]})[0] == 400
    qua = ["/x.jpg"] * (service.Handler.EXIF_LO_TOI_DA + 1)
    assert _goi(may, "POST", "/exif", {"paths": qua})[0] == 400
    assert _goi(may, "POST", "/exif", {"paths": []}) == (200, {"items": []})


def test_r5_health_khai_co(may):
    ma, h = _goi(may, "GET", "/health")
    assert ma == 200 and "exifLo" in h.get("features", []), h.get("features")


# ─────────────────────────────────────────────────────────────────────────────────────────── R6

def test_r6_gia_moi_tam(capsys):
    _can_mau()
    ds = [RAW / t for t in sorted(KY_VONG)] + ([DEMO_JPG] if DEMO_JPG.is_file() else [])
    for p in ds:
        exif.read(p)                                      # ấm cache đĩa + import
    moc = []
    for p in ds:
        t = time.perf_counter()
        for _ in range(20):
            exif.read(p)
        moc.append((p.name, (time.perf_counter() - t) / 20 * 1000))
    with capsys.disabled():
        print("\n  R6 ms/tấm (ấm, trung bình 20 lượt): "
              + " · ".join(f"{ten} {ms:.2f}" for ten, ms in moc))


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q", "-p", "no:cacheprovider"]))
