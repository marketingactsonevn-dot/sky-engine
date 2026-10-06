#!/usr/bin/env python3
"""
THE AI TAB READS IMAGES THROUGH THE SHARED `core.imread` — the Windows Vietnamese-path trap,
§B-16 of `docs/BAY-RETOUCH.md`.

    engine/.venv/bin/python -m pytest engine/tests/test_tab_ai_doc_anh.py -q      (~2 s)

The three AI-tab entry points — `detect.do_file` (/detect), `ground.do_file` (/ground),
`segment_anything.phan_vung_file` (/segment) — used to read user files with bare `cv2.imread`.
Measured on macOS with OpenCV 5.0.0, one JPEG copied to five places:
  · Vietnamese folder + file name, NFC and NFD: `cv2.imread` OPENS it, byte-identical to
    `core.imread`. The Unicode trap does NOT reproduce on macOS — it is a Windows trap (`imread`
    returns None), so that part SIMULATES the Windows behaviour described by the trap;
  · HEIC (selectable in `pick.ts`): `cv2.imread` returns None, `core.imread` returns the image ⇒ the
    AI tab reported «không mở được ảnh» for a photo every other tab opens — REALLY broken on macOS;
  · JPEG tagged Display-P3: `cv2.imread` drops the ICC ⇒ the detector sees different colours from
    the rest of the engine.
(RAW `.cr2 .cr3 .nef .arw` shares the HEIC branch in `core.imread`; no RAW file can be built here, so
there is no separate case — static check 1 guards it.)

TWO THINGS ARE GUARDED:
  1. STATIC — no `cv2.imread`/`cv2.imwrite` call in PRODUCT code (`retouch/`, `server/`, `tools/`,
     `bootstrap.py`): every image read/write goes through `core.imread`/`core.imwrite`. The scanner
     has its own positive control (a hand-built snippet must be caught), so it is never green by
     blindness.
  2. BEHAVIOUR — each AI-tab entry point hands the network EXACTLY the array `core.imread` returns,
     for the four inputs above. The network is replaced by an array-capturing function: no weights,
     no model load.

Positive control at build time: restoring the old `detect.py`/`ground.py`/`segment_anything.py`
(bare `cv2.imread`) turns 13/15 red — check 1 (exactly the three `cv2.imread` lines) and 12/12 cases
of check 2: HEIC «không mở được ảnh» and P3 off by 118/255 are REAL failures on macOS; NFC/NFD fail
under the simulated Windows `cv2.imread` (without the simulation those two cases pass on macOS, as
measured above).
"""
from __future__ import annotations

import ast
import subprocess
import sys
import unicodedata
from pathlib import Path

import cv2
import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))

from retouch import core, detect, ground  # noqa: E402
from retouch import segment_anything as sam  # noqa: E402

#: Mã SẢN PHẨM — thứ chạy trong bản cài. `tests/` và `bench/` được dùng `cv2.imread` (đồ đo, đường
#: dẫn do chính người đo đặt), mã sản phẩm thì không.
SAN_PHAM = (ENGINE / "retouch", ENGINE / "server", ENGINE / "tools", ENGINE / "bootstrap.py")
P3 = Path("/System/Library/ColorSync/Profiles/Display P3.icc")
TEN = "Ảnh cưới Nguyễn Thị Hằng"


# ─── 1 · TĨNH ────────────────────────────────────────────────────────────────────────────────

def _quet(ma: str, ten: str) -> list[str]:
    """Mọi lời gọi `cv2.imread`/`cv2.imwrite` (kể cả `from cv2 import imread`) trong một đoạn mã."""
    ra = []
    for n in ast.walk(ast.parse(ma, filename=ten)):
        if (isinstance(n, ast.Attribute) and n.attr in ("imread", "imwrite")
                and isinstance(n.value, ast.Name) and n.value.id == "cv2"):
            ra.append(f"{ten}:{n.lineno} cv2.{n.attr}")
        elif isinstance(n, ast.ImportFrom) and n.module == "cv2":
            ra += [f"{ten}:{n.lineno} from cv2 import {a.name}"
                   for a in n.names if a.name in ("imread", "imwrite")]
    return ra


def test_may_quet_bat_duoc_loi_goi_dung_tay():
    """Đối chứng dương của máy quét — nó phải bắt đúng ba kiểu viết, và bỏ qua `core.imread`."""
    ma = ("import cv2\nfrom cv2 import imwrite\nfrom . import core\n"
          "a = cv2.imread(p, cv2.IMREAD_COLOR)\nb = core.imread(p)\ncv2.imwrite(q, a)\n")
    assert sorted(_quet(ma, "gia.py")) == ["gia.py:2 from cv2 import imwrite",
                                           "gia.py:4 cv2.imread", "gia.py:6 cv2.imwrite"]


def test_ma_san_pham_khong_goi_cv2_imread_imwrite():
    tep = []
    for goc in SAN_PHAM:
        tep += [goc] if goc.is_file() else sorted(goc.rglob("*.py"))
    assert len(tep) > 50, f"máy quét chỉ thấy {len(tep)} file — sai gốc, không phải sạch"
    ra = [h for f in tep for h in _quet(f.read_text(encoding="utf-8"), str(f.relative_to(ENGINE)))]
    assert not ra, ("mã sản phẩm đọc/ghi ảnh bằng cv2 trần — phải qua core.imread/core.imwrite "
                    "(HEIC/RAW/ICC/đường dẫn Unicode trên Windows):\n  " + "\n  ".join(ra))


# ─── 2 · HÀNH VI ─────────────────────────────────────────────────────────────────────────────

def _anh_goc() -> np.ndarray:
    """Ảnh thử dựng tay 96×64: ba dải màu bão hoà (thứ mà chuyển ICC đổi thấy rõ) + chuyển sắc."""
    y, x = np.mgrid[0:64, 0:96]
    rgb = np.stack([(x * 255 // 95), (y * 255 // 63), ((x + y) * 255 // 158)], -1).astype(np.uint8)
    rgb[:20, :32] = (230, 20, 20)
    rgb[:20, 32:64] = (20, 200, 40)
    rgb[:20, 64:] = (30, 40, 220)
    return rgb


def _tao_heic(duong: Path) -> None:
    """HEIC encode ở TIẾN TRÌNH CON không nạp cv2 — encoder x265 + cv2 chung tiến trình là segfault
    (đo 22/08, xem `test_heic_thumb.py`)."""
    ma = (
        "import sys, numpy as np, pillow_heif\nfrom PIL import Image\n"
        "pillow_heif.register_heif_opener()\n"
        "a = np.frombuffer(sys.stdin.buffer.read(), np.uint8).reshape(64, 96, 3)\n"
        f"Image.fromarray(a).save({str(duong)!r}, quality=90)\n")
    r = subprocess.run([sys.executable, "-c", ma], input=_anh_goc().tobytes(),
                       capture_output=True, timeout=60)
    if r.returncode != 0 or not duong.is_file():
        pytest.fail(f"pillow_heif không encode được HEIC (exit {r.returncode}): "
                    f"{r.stderr.decode(errors='replace')[-300:]} — venv thiếu đường HEIC, "
                    "không phải ca được bỏ qua")


def _dung_dau_vao(goc: Path, ca: str) -> Path:
    """Dựng một đầu vào của ca `ca` dưới `goc`, trả đường dẫn file."""
    from PIL import Image
    if ca in ("nfc", "nfd"):
        thu_muc = goc / unicodedata.normalize(ca.upper(), "Ảnh Raw demo · Đà Lạt")
        thu_muc.mkdir()
        f = thu_muc / unicodedata.normalize(ca.upper(), f"{TEN}.jpg")
        Image.fromarray(_anh_goc()).save(f, quality=95)
        return f
    if ca == "heic":
        f = goc / f"{TEN}.heic"
        _tao_heic(f)
        return f
    if ca == "p3":
        if not P3.is_file():
            pytest.skip(f"máy không có hồ sơ {P3} (chỉ macOS) — ba ca kia vẫn chạy")
        f = goc / "p3.jpg"
        Image.fromarray(_anh_goc()).save(f, quality=95, icc_profile=P3.read_bytes())
        return f
    raise AssertionError(ca)


def _imread_kieu_windows(that):
    """`cv2.imread` như trên Windows: đường dẫn có ký tự ngoài ASCII ⇒ None, IM LẶNG (§B-16 of `docs/BAY-RETOUCH.md`)."""
    def imread(duong, *a, **kw):
        if not str(duong).isascii():
            return None
        return that(duong, *a, **kw)
    return imread


def _cua(ten: str, duong: Path) -> None:
    if ten == "detect":
        detect.do_file(str(duong))
    elif ten == "ground":
        ground.do_file(str(duong), "glasses")
    else:
        sam.phan_vung_file(str(duong), diem=[[0.5, 0.5]], nhan=[1])


@pytest.mark.parametrize("ca", ["nfc", "nfd", "heic", "p3"])
@pytest.mark.parametrize("cua", ["detect", "ground", "segment"])
def test_cua_tab_ai_dua_mang_dung_anh_cua_core_imread(cua, ca, tmp_path, monkeypatch):
    f = _dung_dau_vao(tmp_path, ca)
    muon = core.imread(f)
    assert muon is not None and muon.shape[:2] == (64, 96), f"core.imread không mở được {ca}"

    thay: dict[str, np.ndarray] = {}

    def bat(bgr, *a, **kw):
        thay["anh"] = bgr
        return []

    # MẠNG → hàm bắt mảng. `_phien` bị thay: gọi thật là nạp ONNX (vài trăm MB).
    monkeypatch.setattr(detect, "do", bat)
    monkeypatch.setattr(ground, "_phien", lambda: None)
    monkeypatch.setattr(ground, "co_model", lambda: True)
    monkeypatch.setattr(ground, "do", bat)
    monkeypatch.setattr(sam, "_phien", lambda: None)
    monkeypatch.setattr(sam, "co_model", lambda: True)
    monkeypatch.setattr(sam, "_NHO", {})
    monkeypatch.setattr(sam, "nhung_anh", bat)
    monkeypatch.setattr(sam, "phan_vung", lambda *a, **kw: {})
    # Hành vi Windows của bẫy — trên macOS `cv2.imread` mở được Unicode (đo 24/09, docstring).
    monkeypatch.setattr(cv2, "imread", _imread_kieu_windows(cv2.imread))

    _cua(cua, f)
    anh = thay.get("anh")
    assert anh is not None, f"{cua}: mạng không nhận được ảnh"
    assert anh.shape == muon.shape and anh.dtype == muon.dtype, (cua, ca, anh.shape, muon.shape)
    lech = int(np.abs(anh.astype(np.int16) - muon.astype(np.int16)).max())
    assert lech == 0, f"{cua}/{ca}: mảng đưa mạng lệch core.imread tới {lech}/255 — đọc bằng cửa khác"


def test_ca_p3_thuc_su_phan_biet_hai_cua(tmp_path):
    """Đối chứng cho ca P3: nếu `cv2.imread` và `core.imread` ra TRÙNG nhau trên file này thì ca
    ấy không phân biệt được gì và phép 2 xanh vì đầu vào hiền, không phải vì mã đúng."""
    f = _dung_dau_vao(tmp_path, "p3")
    tran = cv2.imread(str(f), cv2.IMREAD_COLOR)
    assert tran is not None
    lech = int(np.abs(tran.astype(np.int16) - core.imread(f).astype(np.int16)).max())
    assert lech >= 8, f"cv2.imread và core.imread chỉ lệch {lech}/255 trên JPEG P3 — ca vô nghĩa"


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
