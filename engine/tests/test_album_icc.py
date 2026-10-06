# -*- coding: utf-8 -*-
"""
HỒ SƠ ICC ĐÍCH — XEM THỬ IN + CHUYỂN TRANG ALBUM (HM-RT-35, W06 24/09). Gate: `npm run check:retouch:album:icc`.

    cd engine && .venv/bin/python -m pytest tests/test_album_icc.py -q

  · HỒ SƠ THẬT: `Generic CMYK Profile.icc` của macOS (bỏ qua khi máy không có) + sRGB dựng bằng LittleCMS; hồ sơ
    HỎNG (file rác), hệ Lab (không phải đích in), đường tương đối, file vắng ⇒ `IccDichError` nói rõ vì sao.
  · Ý ĐỒ được tôn trọng: màu bão hoà qua CMYK ra số KHÁC nhau giữa «perceptual» và «relative»; ý đồ lạ ⇒ lỗi.
  · GAMUT: xanh lá sRGB bão hoà ra ngoài gamut CMYK, xám giữa ở trong; vòng 8-bit của màu TRONG gamut lệch ~1 ΔE
    (lời hứa ở đầu `icc_dich.py` — `NGUONG_DE = 5` chừa đủ khoảng).
  · XUẤT: `build_pdf` không hồ sơ ⇒ TRÙNG BYTE đường cũ (đối chứng âm); có hồ sơ CMYK ⇒ số CMYK trong PDF là số
    `chuyen` (giải mã lại dòng DCT), hồ sơ Lab ⇒ 400 trước khi ghi byte nào.
  · GẮN HỒ SƠ (25/09, `pdf_icc`): mỗi ảnh `/ICCBased` mang NGUYÊN VĂN hồ sơ (md5), `/N` đúng số kênh, hồ sơ lớp máy in
    ⇒ `/OutputIntents` GTS_PDFX trỏ CÙNG dòng; hồ sơ màn ⇒ không ý định in. Kiểm bằng HAI người đọc không phải trình
    ghi: pypdf `strict=True` (site-packages hệ thống — bỏ qua khi vắng) và một bộ đọc xref chặt viết ngay trong file
    này (luôn chạy). MediaBox trùng đường Pillow. Tên quyển tiếng Việt đọc lại đúng.
  · VẼ THẬT (macOS, `sips` = CoreGraphics): hồ sơ RGB rộng (ROMM) GẮN ⇒ vẽ ra về sRGB lệch ΔE trung vị < 1,5; cùng
    số ấy KHÔNG gắn (đúng thứ đường 24/09 ghi) ⇒ > 6 — đối chứng đỏ ngay trong phép đo. CMYK gắn ⇒ < 2 (cực tính
    `/Decode` Adobe đúng); xám Generic Gray (gamma 1,8) gắn ⇒ lệch L* < 1, không gắn ⇒ > 4.
  · XEM THỬ KHÔNG NUNG VÀO CÔNG THỨC: `RetouchParams` không có trường icc/proof; `pipeline`/`albumpdf` không gọi
    `xem_thu_file`; route `/icc/proof` trả ảnh mô phỏng + mặt nạ đúng khổ khung Sau, và `/icc/profile` từ chối Lab.
"""
from __future__ import annotations

import dataclasses
import hashlib
import io
import json
import re
import shutil
import subprocess
import sys
import threading
import zlib
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path

import numpy as np
import pytest
from PIL import Image, ImageCms

ROOT = Path(__file__).resolve().parents[1]
for _p in (str(ROOT), str(ROOT / "server")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from retouch import albumpdf, icc_dich, pdf_icc  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402

CMYK_MAC = Path("/System/Library/ColorSync/Profiles/Generic CMYK Profile.icc")
can_cmyk = pytest.mark.skipif(not CMYK_MAC.is_file(), reason="máy không có Generic CMYK Profile.icc")


def _ghi_ho_so(tmp_path: Path, ten: str, loai: str) -> Path:
    f = tmp_path / ten
    f.write_bytes(ImageCms.ImageCmsProfile(ImageCms.createProfile(loai)).tobytes())
    return f


def _bao_hoa() -> np.ndarray:
    a = np.zeros((8, 8, 3), np.uint8)
    a[..., 1] = 255                                  # xanh lá sRGB bão hoà
    return a


# ── HỒ SƠ ────────────────────────────────────────────────────────────────────────────────────────

def test_doc_ho_so_that_va_hong(tmp_path):
    srgb = icc_dich.doc_ho_so(str(_ghi_ho_so(tmp_path, "srgb.icc", "sRGB")))
    assert srgb.kenh == "RGB" and srgb.ten
    with pytest.raises(icc_dich.IccDichError, match="Lab|LAB"):
        icc_dich.doc_ho_so(str(_ghi_ho_so(tmp_path, "lab.icc", "LAB")))
    rac = tmp_path / "rac.icc"
    rac.write_bytes(b"khong phai icc" * 50)
    with pytest.raises(icc_dich.IccDichError, match="không phải hồ sơ ICC"):
        icc_dich.doc_ho_so(str(rac))
    with pytest.raises(icc_dich.IccDichError, match="tuyệt đối"):
        icc_dich.doc_ho_so("tuong-doi.icc")
    with pytest.raises(icc_dich.IccDichError, match="không có file"):
        icc_dich.doc_ho_so(str(tmp_path / "vang.icc"))
    with pytest.raises(icc_dich.IccDichError):
        icc_dich.doc_ho_so("")


@can_cmyk
def test_ho_so_cmyk_that_y_do_va_gamut():
    hs = icc_dich.doc_ho_so(str(CMYK_MAC))
    assert hs.kenh == "CMYK" and hs.lop == "prtr"
    sat = _bao_hoa()
    assert icc_dich.chuyen(sat, hs).shape == (8, 8, 4)
    # Ý đồ + bù điểm đen ĐƯỢC ĐỌC: trên dải màu ngẫu nhiên hai ý đồ (và bpc bật/tắt) ra số CMYK khác nhau
    # (đo 24/09: 5 825 và 8 764 / 16 384 phần tử khác). Xanh lá bão hoà một mình thì trùng — nên không đo bằng nó.
    ngau = np.random.default_rng(0).integers(0, 256, (64, 64, 3), dtype=np.uint8)
    c_rel = icc_dich.chuyen(ngau, hs, "relative", True)
    assert c_rel.dtype == np.uint8
    assert int((c_rel != icc_dich.chuyen(ngau, hs, "perceptual", True)).sum()) > 1000
    assert int((c_rel != icc_dich.chuyen(ngau, hs, "relative", False)).sum()) > 1000
    with pytest.raises(icc_dich.IccDichError):
        icc_dich.chuyen(sat, hs, "saturation", True)
    # Đối chứng dương / âm của mặt nạ gamut.
    assert icc_dich.ti_le_ngoai(icc_dich.ngoai_gamut(sat, hs)) == 1.0
    xam = np.full((8, 8, 3), 128, np.uint8)
    assert icc_dich.ti_le_ngoai(icc_dich.ngoai_gamut(xam, hs)) == 0.0
    # Lời hứa đầu file: vòng 8-bit của màu TRONG gamut lệch ~1 ΔE (dưới ngưỡng 5 nhiều).
    # «Trong gamut» chắc chắn = gần trung tính (xám 60–200 ± 8 mỗi kênh). Đo 24/09: dải ngẫu nhiên rộng hơn có đuôi
    # p99 14 ΔE — những màu ấy NGOÀI gamut CMYK thật, đúng thứ mặt nạ phải bắt.
    rng = np.random.default_rng(3)
    xam_nen = rng.integers(60, 200, (64, 64, 1)).astype(np.int16)
    trong = np.clip(xam_nen + rng.integers(-8, 9, (64, 64, 3)), 0, 255).astype(np.uint8)
    xuoi = icc_dich._ap(icc_dich._bien_doi(hs, "xuoi", "relative", False), trong, "RGB")
    ve = icc_dich._ap(icc_dich._bien_doi(hs, "nguoc", "relative", False), xuoi, "CMYK")
    de = np.sqrt(((icc_dich._lab(trong) - icc_dich._lab(ve)) ** 2).sum(axis=-1))
    assert float(np.median(de)) < 2.0 and float(de.max()) < icc_dich.NGUONG_DE, (float(np.median(de)), float(de.max()))
    # Xem thử = xuôi rồi ngược: ảnh sRGB cùng khổ, mặt nạ bool cùng khổ.
    xem, mat = icc_dich.mo_phong(sat, hs)
    assert xem.shape == sat.shape and mat.shape == sat.shape[:2] and mat.all()
    with pytest.raises(icc_dich.IccDichError):
        icc_dich.mo_phong(sat.astype(np.float32), hs)


# ── XUẤT PDF ──────────────────────────────────────────────────────────────────────────────────────

def _trang(tmp_path: Path, n: int = 2) -> list[str]:
    ds = []
    rng = np.random.default_rng(5)
    for i in range(n):
        a = np.clip(rng.normal(128, 50, (118, 177, 3)), 0, 255).astype(np.uint8)
        a[:20, :20] = (0, 255, 0)
        f = tmp_path / f"trang-{i + 1:03d}.jpg"
        Image.fromarray(a).save(f, quality=95, subsampling=0)
        ds.append(str(f))
    return ds


def _kho_mm() -> tuple[float, float]:
    return (177 / 300 * 25.4, 118 / 300 * 25.4)


def test_pdf_khong_ho_so_trung_byte(tmp_path):
    ds = _trang(tmp_path)
    a = albumpdf.build_pdf(ds, _kho_mm(), str(tmp_path / "a.pdf"))
    b = albumpdf.build_pdf(ds, _kho_mm(), str(tmp_path / "b.pdf"), ho_so=None)
    ba, bb = Path(a["path"]).read_bytes(), Path(b["path"]).read_bytes()
    # Tiêu đề PDF mang tên file («a»/«b») — so sau khi bỏ đúng dòng ấy.
    bo = re.compile(rb"/Title \([^)]*\)")
    assert bo.sub(b"", ba) == bo.sub(b"", bb)
    assert a["icc"] is None and b"/DeviceRGB" in ba and b"/DeviceCMYK" not in ba


@can_cmyk
def test_pdf_ho_so_cmyk_chuyen_trang(tmp_path):
    ds = _trang(tmp_path)
    hs = icc_dich.doc_ho_so(str(CMYK_MAC))
    kq = albumpdf.build_pdf(ds, _kho_mm(), str(tmp_path / "cmyk.pdf"), ho_so=hs, y_do="perceptual", bpc=True)
    raw = Path(kq["path"]).read_bytes()
    assert kq["icc"] == {"ten": hs.ten, "kenh": "CMYK", "yDo": "perceptual", "bpc": True,
                         "nhung": True, "yDinhIn": "GTS_PDFX"}
    # 25/09: ảnh không còn là `/DeviceCMYK` trần — mỗi trang `/ICCBased` (DeviceCMYK chỉ còn là `/Alternate` của MỘT
    # dòng hồ sơ dùng chung). Phần gắn hồ sơ đo kỹ ở các phép `test_pdf_icc_*` bên dưới.
    assert raw.count(b"/ColorSpace [/ICCBased ") == 2 and raw.count(b"/Alternate /DeviceCMYK") == 1
    assert b"/DeviceRGB" not in raw and kq["soTrang"] == 2
    # Giải mã lại dòng DCT của trang 1: số CMYK phải là số `chuyen` (lệch JPEG q95 4:4:4).
    m = re.search(rb"stream\r?\n(\xff\xd8.*?\xff\xd9)\r?\nendstream", raw, re.S)
    assert m
    ve = np.asarray(Image.open(io.BytesIO(m.group(1))).convert("CMYK"), np.int16)
    mong = icc_dich.chuyen(np.asarray(Image.open(ds[0]).convert("RGB")), hs, "perceptual", True).astype(np.int16)
    assert ve.shape == mong.shape
    assert float(np.median(np.abs(ve - mong))) <= 2.0


# ── XEM THỬ KHÔNG NUNG VÀO CÔNG THỨC / ĐƯỜNG XUẤT ─────────────────────────────────────────────────

def test_xem_thu_khong_vao_cong_thuc_va_duong_xuat():
    ten = {f.name for f in dataclasses.fields(RetouchParams)}
    assert not {t for t in ten if "icc" in t or "proof" in t or "xem_thu" in t}
    for f in ("pipeline.py", "color.py", "albumpdf.py", "pdf_icc.py", "params.py"):
        assert "xem_thu_file" not in (ROOT / "retouch" / f).read_text(encoding="utf-8"), f


def _post(port: int, path: str, body: dict):
    c = HTTPConnection("127.0.0.1", port, timeout=120)
    c.request("POST", path, body=json.dumps(body), headers={"Content-Type": "application/json"})
    r = c.getresponse()
    data = r.read()
    c.close()
    return r.status, json.loads(data or b"{}")


@can_cmyk
def test_route_profile_proof_va_album(tmp_path, monkeypatch):
    import base64

    from server import service

    anh = np.zeros((90, 120, 3), np.uint8)
    anh[:, :60] = (0, 255, 0)                       # nửa trái xanh lá bão hoà (ngoài gamut CMYK)
    anh[:, 60:] = (128, 128, 128)                   # nửa phải xám giữa (trong gamut)
    f = tmp_path / "p.png"
    Image.fromarray(anh).save(f)
    lab = _ghi_ho_so(tmp_path, "lab.icc", "LAB")
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        c = HTTPConnection("127.0.0.1", port, timeout=10)
        c.request("GET", "/health")
        ft = json.loads(c.getresponse().read())["features"]
        assert "iccDich" in ft and "iccNhung" in ft
        c.close()
        st, r = _post(port, "/icc/profile", {"path": str(CMYK_MAC)})
        assert st == 200 and r["ok"] and r["hoSo"]["kenh"] == "CMYK"
        st, r = _post(port, "/icc/profile", {"path": str(lab)})
        assert st == 400 and "Lab" in r["error"].replace("LAB", "Lab")
        params = {"color": {"exposure": 0.0}}
        truoc = json.dumps(params, sort_keys=True)
        st, r = _post(port, "/icc/proof", {"path": str(f), "params": params, "maxSize": 400,
                                           "icc": {"path": str(CMYK_MAC), "yDo": "relative", "bpc": True}})
        assert st == 200, r
        assert json.dumps(params, sort_keys=True) == truoc            # route không ghi gì vào công thức gửi lên
        assert (r["w"], r["h"]) == (120, 90) and 0.35 < r["tiLeNgoai"] < 0.65
        xem = np.asarray(Image.open(io.BytesIO(base64.b64decode(r["jpg"]))).convert("RGB"))
        mat = np.asarray(Image.open(io.BytesIO(base64.b64decode(r["gamutPng"]))))
        assert xem.shape == (90, 120, 3) and mat.shape == (90, 120, 4)
        assert mat[:, :50, 3].min() > 0 and mat[:, 70:, 3].max() == 0
        # Mô phỏng thật sự đổi màu vùng ngoài gamut (xanh lá sRGB không in được nguyên màu).
        assert int(np.abs(xem[:, :50].astype(int) - anh[:, :50]).max()) > 20
        st, r = _post(port, "/icc/proof", {"path": str(f), "params": {}, "icc": {"path": str(lab)}})
        assert st == 400
        st, r = _post(port, "/icc/proof", {"path": str(f), "params": {},
                                           "icc": {"path": str(CMYK_MAC), "yDo": "saturation"}})
        assert st == 400
        st, r = _post(port, "/album/pdf", {"trang": _trang(tmp_path, 1), "khoMm": dict(zip("wh", _kho_mm())),
                                           "out": str(tmp_path / "x.pdf"), "icc": {"path": str(lab)}})
        assert st == 400 and not (tmp_path / "x.pdf").exists()
        st, r = _post(port, "/album/pdf", {"trang": _trang(tmp_path, 1), "khoMm": dict(zip("wh", _kho_mm())),
                                           "out": str(tmp_path / "y.pdf"),
                                           "icc": {"path": str(CMYK_MAC), "yDo": "perceptual", "bpc": False}})
        assert st == 200 and r["icc"]["kenh"] == "CMYK" and r["icc"]["bpc"] is False
        assert r["icc"]["nhung"] is True and r["icc"]["yDinhIn"] == "GTS_PDFX"
        assert b"/ICCBased" in (tmp_path / "y.pdf").read_bytes()
    finally:
        httpd.shutdown()
        httpd.server_close()


# ── GẮN HỒ SƠ VÀO PDF (25/09, `pdf_icc`) ───────────────────────────────────────────────────────────

HS_DIR = Path("/System/Library/ColorSync/Profiles")
ROMM = HS_DIR / "ROMM RGB.icc"                       # lớp mntr, ICC v4 — RGB RỘNG: hiện sai rõ nếu không gắn
XAM_18 = HS_DIR / "Generic Gray Profile.icc"         # lớp mntr, ICC v2 — gamma khác sRGB: xám lệch nếu không gắn
can_rgb_xam = pytest.mark.skipif(not (ROMM.is_file() and XAM_18.is_file()), reason="máy không có ROMM/Generic Gray")


def _md5(b: bytes) -> str:
    return hashlib.md5(b).hexdigest()


class _DocChat:
    """
    BỘ ĐỌC PDF CHẶT, KHÔNG PHỤ THUỘC GÌ — người đọc thứ hai, luôn chạy (pypdf có thể vắng). Nó KHÔNG tha thứ như trình
    đọc thường: `startxref` phải trỏ đúng chữ `xref`, MỖI mục xref phải trỏ đúng đầu `n 0 obj`, `/Size` phải bằng số
    mục, dòng phải dài đúng `/Length` rồi gặp `endstream`. Chỉ hiểu những gì một PDF ảnh-toàn-trang cần.
    """

    def __init__(self, raw: bytes):
        self.raw = raw
        assert raw.startswith(b"%PDF-1.") and raw.rstrip().endswith(b"%%EOF")
        self.phien_ban = raw[5:8].decode()
        m = re.search(rb"startxref\s+(\d+)\s+%%EOF\s*$", raw)
        assert m, "thiếu startxref"
        x = int(m.group(1))
        assert raw[x:x + 4] == b"xref", "startxref không trỏ vào bảng xref"
        m2 = re.match(rb"xref\n0 (\d+)\n", raw[x:])
        assert m2
        n = int(m2.group(1))
        bang = raw[x + m2.end(): x + m2.end() + 20 * n]
        assert bang[:20] == b"0000000000 65535 f \n"
        self.off: dict[int, int] = {}
        for i in range(1, n):
            muc = bang[20 * i: 20 * i + 20]
            assert re.fullmatch(rb"\d{10} 00000 n \n", muc), muc
            o = int(muc[:10])
            assert raw[o:].startswith(b"%d 0 obj" % i), f"xref của object {i} trỏ sai chỗ"
            self.off[i] = o
        tr = re.search(rb"trailer\s*<<(.*?)>>\s*startxref", raw[x:], re.S)
        assert tr and int(re.search(rb"/Size (\d+)", tr.group(1)).group(1)) == n
        self.root = int(re.search(rb"/Root (\d+) 0 R", tr.group(1)).group(1))

    def dict_(self, i: int) -> bytes:
        o = self.off[i]
        dau = self.raw.index(b"obj\n", o) + 4
        het = min(k for k in (self.raw.find(b"\nstream\n", dau), self.raw.find(b"\nendobj", dau)) if k >= 0)
        return self.raw[dau:het]

    def stream(self, i: int) -> bytes:
        d = self.dict_(i)
        dai = int(re.search(rb"/Length (\d+)", d).group(1))
        dau = self.raw.index(b"\nstream\n", self.off[i]) + 8
        assert self.raw[dau + dai: dau + dai + 10] == b"\nendstream", f"/Length của object {i} sai"
        b = self.raw[dau: dau + dai]
        return zlib.decompress(b) if b"/FlateDecode" in d else b

    def ref(self, d: bytes, khoa: bytes) -> int:
        return int(re.search(re.escape(khoa) + rb"\s+(\d+) 0 R", d).group(1))

    def trang(self) -> list[int]:
        pages = self.ref(self.dict_(self.root), b"/Pages")
        return [int(k) for k in re.findall(rb"(\d+) 0 R", re.search(rb"/Kids \[(.*?)\]", self.dict_(pages)).group(1))]


def _trang_mau(tmp_path: Path) -> list[str]:
    return _trang(tmp_path, 2)


@can_cmyk
def test_pdf_icc_nhung_doc_chat_khong_phu_thuoc(tmp_path):
    """CMYK lớp máy in: mỗi ảnh ICCBased N=4 mang đúng hồ sơ; OutputIntent GTS_PDFX trỏ CÙNG dòng; xref chặt."""
    ds = _trang_mau(tmp_path)
    hs = icc_dich.doc_ho_so(str(CMYK_MAC))
    kq = albumpdf.build_pdf(ds, _kho_mm(), str(tmp_path / "quyen.pdf"), ho_so=hs, dau_cat_mm=3.0, tran_le_mm=1.0)
    d = _DocChat(Path(kq["path"]).read_bytes())
    assert d.phien_ban == "1.4"                                 # hồ sơ v2.2 ⇒ 1.4 (đủ cho /OutputIntents)
    trang = d.trang()
    assert len(trang) == 2
    icc_refs = set()
    for t in trang:
        td = d.dict_(t)
        anh = int(re.search(rb"/XObject << /image (\d+) 0 R", td).group(1))
        ad = d.dict_(anh)
        assert b"/Filter /DCTDecode" in ad and b"/Decode [1 0 1 0 1 0 1 0]" in ad
        icc_refs.add(d.ref(ad, b"/ColorSpace [/ICCBased"))
        assert d.stream(anh)[:2] == b"\xff\xd8"
    assert len(icc_refs) == 1                                   # MỘT dòng hồ sơ cho cả quyển
    (icc,) = icc_refs
    assert re.search(rb"/N 4\b", d.dict_(icc)) and b"/Alternate /DeviceCMYK" in d.dict_(icc)
    assert _md5(d.stream(icc)) == _md5(hs.du_lieu) == _md5(CMYK_MAC.read_bytes())
    cat = d.dict_(d.root)
    assert b"/OutputIntents [<< /Type /OutputIntent /S /GTS_PDFX" in cat
    assert d.ref(cat, b"/DestOutputProfile") == icc
    assert b"/GTS_PDFXVersion" not in d.raw                     # không tự nhận là PDF/X


@can_cmyk
@can_rgb_xam
def test_pdf_icc_pypdf_doc_doc_lap(tmp_path):
    """pypdf strict=True (người đọc độc lập) — ba hệ màu, ý định in chỉ cho lớp máy in, MediaBox trùng đường Pillow."""
    pypdf = pytest.importorskip("pypdf")
    ds = _trang_mau(tmp_path)
    goc = albumpdf.build_pdf(ds, _kho_mm(), str(tmp_path / "srgb.pdf"), dau_cat_mm=3.0, tran_le_mm=1.0)
    mb_goc = [float(v) for v in pypdf.PdfReader(goc["path"], strict=True).pages[0].mediabox]
    for f, n, alt, oi, pb in ((CMYK_MAC, 4, "/DeviceCMYK", True, "%PDF-1.4"),
                              (ROMM, 3, "/DeviceRGB", False, "%PDF-1.7"),
                              (XAM_18, 1, "/DeviceGray", False, "%PDF-1.4")):
        hs = icc_dich.doc_ho_so(str(f))
        kq = albumpdf.build_pdf(ds, _kho_mm(), str(tmp_path / "Quyển cưới (Hà Nội).pdf"), ho_so=hs,
                                dau_cat_mm=3.0, tran_le_mm=1.0)
        assert kq["icc"]["nhung"] is True and kq["icc"]["yDinhIn"] == ("GTS_PDFX" if oi else None)
        r = pypdf.PdfReader(kq["path"], strict=True)
        assert r.pdf_header == pb and len(r.pages) == 2
        assert r.metadata.title == "Quyển cưới (Hà Nội)"
        for pg in r.pages:
            assert [float(v) for v in pg.mediabox] == pytest.approx(mb_goc, abs=1e-3)
            x = pg["/Resources"]["/XObject"]["/image"].get_object()
            cs = x["/ColorSpace"]
            assert cs[0] == "/ICCBased"
            dong = cs[1].get_object()
            assert dong["/N"] == n and dong["/Alternate"] == alt
            assert _md5(dong.get_data()) == _md5(f.read_bytes()), f.name
        ois = r.trailer["/Root"].get("/OutputIntents")
        if oi:
            o = ois[0].get_object()
            assert o["/S"] == "/GTS_PDFX" and o["/Info"] == hs.ten
            assert _md5(o["/DestOutputProfile"].get_object().get_data()) == _md5(f.read_bytes())
        else:
            assert ois is None


def test_pdf_icc_chuoi_va_ghi_do(tmp_path, monkeypatch):
    """Chuỗi PDF; hồ sơ rác bị từ chối; lỗi giữa quyển ⇒ KHÔNG còn PDF cụt lẫn `.part`."""
    assert pdf_icc.chuoi_pdf("Lab (A) \\ 1") == b"(Lab \\(A\\) \\\\ 1)"
    assert pdf_icc.chuoi_pdf("Quyển") == b"<FEFF" + "Quyển".encode("utf-16-be").hex().upper().encode() + b">"
    with pytest.raises(albumpdf.AlbumPdfError):             # PdfIccError là AlbumPdfError ⇒ route trả 400
        pdf_icc.PdfIcc(io.BytesIO(), b"x" * 200, "CMYK", "rác", y_dinh_in=True)
    srgb = icc_dich.doc_ho_so(str(_ghi_ho_so(tmp_path, "srgb.icc", "sRGB")))
    ds = _trang(tmp_path, 3)
    goc = pdf_icc.PdfIcc.them_trang
    dem = {"n": 0}

    def hong(self, *a, **k):
        dem["n"] += 1
        if dem["n"] == 2:
            raise OSError("đĩa đầy (giả)")
        return goc(self, *a, **k)

    monkeypatch.setattr(pdf_icc.PdfIcc, "them_trang", hong)
    with pytest.raises(OSError):
        albumpdf.build_pdf(ds, _kho_mm(), str(tmp_path / "cut.pdf"), ho_so=srgb)
    assert not (tmp_path / "cut.pdf").exists() and not list(tmp_path.glob("cut.pdf.part-*"))


def _ve_bang_coregraphics(pdf: Path) -> np.ndarray:
    """PDF → PNG bằng `sips` (CoreGraphics/ColorSync của macOS), rồi về sRGB theo hồ sơ nhúng trong PNG."""
    png = pdf.with_suffix(".png")
    subprocess.run(["sips", "-s", "format", "png", str(pdf), "--out", str(png)], check=True, capture_output=True)
    with Image.open(png) as im:
        prof = im.info.get("icc_profile")
        rgb = im.convert("RGB")
    if prof:
        rgb = ImageCms.profileToProfile(rgb, ImageCms.ImageCmsProfile(io.BytesIO(prof)), ImageCms.createProfile("sRGB"),
                                        renderingIntent=ImageCms.Intent.RELATIVE_COLORIMETRIC)
    return np.asarray(rgb)


#: 24 ô màu vừa phải (da, trời, lá, xám) — TRONG gamut CMYK, để sai số đo là sai số gắn hồ sơ chứ không phải gamut.
_O_MAU = [(128, 128, 128), (200, 160, 140), (90, 120, 160), (160, 90, 80), (110, 150, 100), (220, 220, 220),
          (60, 60, 60), (180, 140, 100), (140, 100, 140), (100, 160, 160), (210, 180, 120), (80, 100, 70),
          (230, 200, 190), (150, 150, 170), (120, 80, 60), (170, 190, 150), (190, 120, 120), (100, 100, 130),
          (240, 240, 240), (30, 30, 30), (128, 100, 90), (90, 140, 120), (160, 160, 120), (200, 200, 170)]


def _lech_o(goc: np.ndarray, ve: np.ndarray, chi_l: bool = False) -> tuple[float, float]:
    assert ve.shape == goc.shape, ve.shape
    v = []
    for k in range(len(_O_MAU)):
        r, c = divmod(k, 6)
        sl = (slice(r * 40 + 10, r * 40 + 30), slice(c * 40 + 10, c * 40 + 30))
        a, b = icc_dich._lab(goc[sl]).reshape(-1, 3).mean(0), icc_dich._lab(ve[sl]).reshape(-1, 3).mean(0)
        v.append(abs(float(a[0] - b[0])) if chi_l else float(np.sqrt(((a - b) ** 2).sum())))
    return float(np.median(v)), float(max(v))


@pytest.mark.skipif(sys.platform != "darwin" or shutil.which("sips") is None, reason="cần sips (CoreGraphics) của macOS")
@can_cmyk
@can_rgb_xam
def test_pdf_icc_ve_that_coregraphics(tmp_path):
    """
    Trình vẽ PDF THẬT của hệ điều hành đọc hồ sơ gắn: PDF 72 DPI (1 px = 1 pt ⇒ `sips` vẽ đúng 240×160).
    Đo 25/09: ROMM gắn 0,68/2,05 ΔE (trung vị/max) · không gắn 10,02/18,98 · CMYK gắn 0,97/2,93 · xám 1,8 gắn
    ΔL* 0,21/0,46 · không gắn 7,05/8,12. CMYK KHÔNG có đối chứng đỏ bằng vẽ: hồ sơ CMYK mặc định của CoreGraphics
    chính là Generic CMYK (hồ sơ CMYK duy nhất trên máy) — phần gắn CMYK do hai bộ đọc ở trên đo.
    """
    a = np.zeros((160, 240, 3), np.uint8)
    for k, c in enumerate(_O_MAU):
        r, cc = divmod(k, 6)
        a[r * 40:(r + 1) * 40, cc * 40:(cc + 1) * 40] = c
    f = tmp_path / "o.png"
    Image.fromarray(a).save(f)
    kho = (240 / 72 * 25.4, 160 / 72 * 25.4)

    def cu(hs, ten):                    # ĐÚNG thứ đường 24/09 ghi: số của hồ sơ, Device*, không gắn gì
        mode = {"CMYK": "CMYK", "RGB": "RGB", "GRAY": "L"}[hs.kenh]
        so = icc_dich.chuyen(a, hs, "relative", True)
        p = tmp_path / ten
        Image.frombytes(mode, (240, 160), np.ascontiguousarray(so).tobytes()).save(
            p, "PDF", dpi=(72.0, 72.0), quality=albumpdf.PDF_QUALITY, subsampling=0)
        return p

    romm = icc_dich.doc_ho_so(str(ROMM))
    gan = _lech_o(a, _ve_bang_coregraphics(Path(albumpdf.build_pdf([str(f)], kho, str(tmp_path / "romm.pdf"),
                                                                   dpi=72.0, ho_so=romm)["path"])))
    khong = _lech_o(a, _ve_bang_coregraphics(cu(romm, "romm-cu.pdf")))
    assert gan[0] < 1.5 and gan[1] < 3.5, gan
    assert khong[0] > 6.0, khong                          # đối chứng: phép đo PHÂN BIỆT được gắn/không gắn

    cmyk = icc_dich.doc_ho_so(str(CMYK_MAC))
    c = _lech_o(a, _ve_bang_coregraphics(Path(albumpdf.build_pdf([str(f)], kho, str(tmp_path / "cmyk.pdf"),
                                                                 dpi=72.0, ho_so=cmyk)["path"])))
    assert c[0] < 2.0 and c[1] < 4.5, c                    # cực tính /Decode Adobe đúng, dòng ICC N=4 vẽ được

    xam = icc_dich.doc_ho_so(str(XAM_18))
    gx = _lech_o(a, _ve_bang_coregraphics(Path(albumpdf.build_pdf([str(f)], kho, str(tmp_path / "xam.pdf"),
                                                                  dpi=72.0, ho_so=xam)["path"])), chi_l=True)
    kx = _lech_o(a, _ve_bang_coregraphics(cu(xam, "xam-cu.pdf")), chi_l=True)
    assert gx[0] < 1.0 and gx[1] < 2.0, gx
    assert kx[0] > 4.0, kx


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    raise SystemExit(pytest.main([__file__, "-q"]))
