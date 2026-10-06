"""
HM-KT-06 — huỷ hợp tác cho `/preview` theo số thế hệ, cắt ở RANH BƯỚC.

Rủi ro nặng nhất của việc cắt giữa chừng một khung là Ô ĐỆM GHI DỞ: lượt bị cắt để lại trong
`GeomCache`/`PortraitCache`/`OMemoPhien`/`MaskCache` một mảng chưa xong dưới khoá của một công thức,
và lượt sau trúng ô ⇒ ảnh sai im lặng. Nên phép thử chính ở đây là TRÙNG BIT, tất định (cờ giả đếm
lượt đọc — không phụ thuộc giờ máy), VÉT CẠN mọi ranh bước của bốn kiểu kéo:

  A · Sổ lượt đang tính (`huy_preview`): cắt đúng lượt ≤ số, không dính lượt ghi sổ SAU lệnh huỷ
      (app nạp lại đếm từ 1 — mức sàn toàn cục sẽ giết mọi lượt của nó), `theHe` 0 không ghi sổ.
  B · IDENTITY: không cờ ⇒ `_moc_preview()` trả ĐÚNG giá trị cũ (`None` / `_ghi_buoc`); cờ không bao giờ
      bật ⇒ khung trùng bit khung không cờ.
  C · Vét cạn: với mỗi ranh k của khung B (Màu · Da · Bóp mặt · Cắt ảnh), cắt B ở k ⇒ phải ném
      `Cancelled`; rồi khung C (giá trị kế) VÀ khung B dựng lại trên CÙNG phiên phải trùng bit khung
      dựng thẳng trên phiên mới. Một ô ghi dở ở bất kỳ ranh nào là đỏ ở đây.
  D · Đường thật `render_preview(the_he=…)` + route `POST /preview-huy` + 409 `{huy:true}` + cờ `/health`.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_preview_huy.py -q
"""
from __future__ import annotations

import copy
import dataclasses
import json
import sys
import threading
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
for _p in (str(ROOT), str(ROOT / "server")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from retouch import huy_preview, pipeline                 # noqa: E402
from retouch.params import RetouchParams, preset_for      # noqa: E402

ANH = ROOT.parent / "Demo" / "Ảnh Raw demo" / "BCPP_03062026_L3_8.JPG"
#: Khổ nhỏ cho nhanh — ô đệm/memo cư xử như nhau ở mọi khổ (khoá không chứa khổ ngoài phiên).
KHO = 640

can_anh = pytest.mark.skipif(not ANH.exists(), reason="thiếu ảnh studio Demo/Ảnh Raw demo")


class CoDem:
    """Cờ giả TẤT ĐỊNH: lần đọc `huy` thứ k+1 trở đi trả True — tức cắt đúng ở ranh bước thứ k (đếm từ 0)."""

    def __init__(self, k: int) -> None:
        self.the_he = 1
        self.k = k
        self.doc = 0

    @property
    def huy(self) -> bool:
        self.doc += 1
        return self.doc > self.k


def _cong_thuc() -> RetouchParams:
    """Preset nữ + đủ các nhóm có ô đệm/memo riêng: màu, tông, da, trang điểm, bóp mặt, cắt."""
    p = preset_for("female")
    p.color.temperature = 8.0
    p.color.exposure = 0.15
    p.color.contrast = 12.0
    p.color.highlights = -22.0
    p.curve.rgb = [0.0, 0.0, 0.25, 0.22, 0.75, 0.79, 1.0, 1.0]
    p.hsl.orange.saturation = -6.0
    p.skin.texture = 15.0
    p.makeup.lips.amount = 25.0
    p.reshape.face_l = p.reshape.face_r = -10.0
    p.reshape.eye_size_l = p.reshape.eye_size_r = 8.0
    p.crop.rect = [0.04, 0.02, 0.92, 0.94]
    p.crop.angle = 2.5
    return p


def _keo(nhom: str, i: int) -> RetouchParams:
    """Công thức MỚI mỗi khung (mutate tại chỗ thì trúng GeomCache oan — xem `bench/time_drag.py`)."""
    p = _cong_thuc()
    if nhom == "mau":
        p.color.temperature = 8.0 + 3.0 * i
    elif nhom == "da":
        p.skin.freq_sep = 45.0 + 6.0 * i
    elif nhom == "bop_mat":
        p.reshape.face_l = p.reshape.face_r = -10.0 - 4.0 * i
    elif nhom == "cat_anh":
        p.crop.angle = 2.5 + 0.7 * i
    return p


_APPLY_GOC = pipeline.apply


def _apply_lama_dong_bo(*a, **kw):
    """LaMa ĐỒNG BỘ trong lượt dựng (`lama_nen=False`) thay cho trạm nền. Trạm nền ghi memo xong vào lúc nào tuỳ
    giờ máy, nên khung dựng TRƯỚC và SAU lúc ấy khác nhau hợp lệ (bản tần-số chờ LaMa ↔ bản đầy) — so trùng bit
    trên đường nền là so hai thời điểm, đỏ ngẫu nhiên (đo 24/09: bop_mat xanh khi chạy riêng, đỏ khi chạy cả bộ).
    Đồng bộ thì mọi khung là bản đầy, ô đệm/memo đi y đường thật — chỉ bỏ biến thời gian."""
    if kw.get("lama_nen") is None:
        kw["lama_nen"] = False
    return _APPLY_GOC(*a, **kw)


@pytest.fixture(autouse=True)
def _lama_dong_bo():
    with patch.object(pipeline, "apply", _apply_lama_dong_bo):
        yield


def _dung(s: "pipeline.Session", p: RetouchParams, co=None) -> np.ndarray:
    pipeline._HUY_TLS.co = co
    try:
        return np.array(s.render(copy.deepcopy(p)), copy=True)
    finally:
        pipeline._HUY_TLS.co = None


# ─────────────────────────────────────────────────────────────────────────────── A · sổ

def test_so_luot_cat_dung_luot_va_khong_dinh_luot_sau():
    assert huy_preview.so_dang_tinh() == 0
    with huy_preview.luot(0) as khong:
        assert khong is None and huy_preview.so_dang_tinh() == 0
    with huy_preview.luot(5) as a, huy_preview.luot(7) as b:
        assert huy_preview.so_dang_tinh() == 2
        assert huy_preview.huy(6) == 1
        assert a.huy and not b.huy
        assert huy_preview.huy(6) == 0          # đã bật rồi — không đếm lại
        assert huy_preview.huy(7) == 1 and b.huy
    assert huy_preview.so_dang_tinh() == 0
    # App nạp lại đếm từ 1: lệnh huỷ số LỚN trước đó không được dính lượt ghi sổ SAU nó.
    assert huy_preview.huy(10_000) == 0
    with huy_preview.luot(1) as c:
        assert not c.huy
    # Lượt đã xong (rời sổ) thì lệnh huỷ muộn trả 0 — không có gì để cắt.
    assert huy_preview.huy(1) == 0


# ─────────────────────────────────────────────────────────────────────────── B · IDENTITY

def test_khong_co_thi_moc_y_nhu_cu():
    assert getattr(pipeline._HUY_TLS, "co", None) is None
    with patch.object(pipeline, "_DO_BUOC", False):
        assert pipeline._moc_preview() is None
    with patch.object(pipeline, "_DO_BUOC", True):
        assert pipeline._moc_preview() is pipeline._ghi_buoc


@can_anh
def test_co_khong_bat_thi_trung_bit_khung_khong_co():
    s = pipeline.Session(ANH, KHO).warm()
    p = _cong_thuc()
    s._geom.clear(); s._portrait.clear(); s._omemo.clear()
    goc = _dung(s, p)
    s._geom.clear(); s._portrait.clear(); s._omemo.clear()
    co = huy_preview.Co(3)                      # cờ thật, không ai bật
    assert np.array_equal(_dung(s, p, co), goc)


# ──────────────────────────────────────────────────────────── C · vét cạn mọi ranh bước

def _so_ranh(s: "pipeline.Session", p: RetouchParams) -> int:
    """Số ranh bước (lần đọc cờ) của một khung — dựng với cờ không bao giờ bật."""
    co = CoDem(10 ** 9)
    _dung(s, p, co)
    return co.doc


_SAN_RANH = {"mau": 10, "da": 5, "bop_mat": 2, "cat_anh": 1}


@can_anh
@pytest.mark.parametrize("nhom", ["mau", "da", "bop_mat", "cat_anh"])
def test_cat_o_moi_ranh_khong_de_lai_o_ghi_do(nhom):
    s = pipeline.Session(ANH, KHO).warm()
    moi = pipeline.Session(ANH, KHO).warm()      # phiên đối chiếu: dựng thẳng, không lịch sử đệm
    pA, pB, pC = _keo(nhom, 1), _keo(nhom, 2), _keo(nhom, 3)
    ref_b = _dung(moi, pB)
    moi._geom.clear(); moi._portrait.clear(); moi._omemo.clear()
    ref_c = _dung(moi, pC)
    _dung(s, pA)                                 # khung trước của cú kéo — ô đệm/memo đã ấm như app thật
    n = _so_ranh(s, pB)
    # Sàn số ranh theo đường ô đệm: Màu trượt mọi ô (cả chuỗi), Da trượt ô chân dung, Bóp mặt TRÚNG ô chân dung (chỉ
    # warp + đuôi), Cắt ảnh TRÚNG ô Geom (chỉ đuôi hình học). Tụt dưới sàn = thước/điểm huỷ bị nối hỏng.
    assert n >= _SAN_RANH[nhom], f"{nhom}: chỉ {n} ranh bước — thước hỏng?"
    print(f"{nhom}: {n} ranh bước")
    for k in range(n):
        _dung(s, pA)                             # về trạng thái đệm của khung trước
        with pytest.raises(pipeline.Cancelled):
            _dung(s, pB, CoDem(k))
        assert np.array_equal(_dung(s, pC), ref_c), f"{nhom}: khung KẾ sai sau khi cắt ở ranh {k}/{n}"
        assert np.array_equal(_dung(s, pB), ref_b), f"{nhom}: dựng lại khung BỊ CẮT sai ở ranh {k}/{n}"


@can_anh
def test_doi_chung_duong_o_ghi_do_bi_bat():
    """ĐỐI CHỨNG DƯƠNG của C: gài tay đúng cái hoạ C canh — một ô Geom mang mảng CHƯA XONG dưới khoá của khung bị cắt
    (như một `put` chạy trước khi đoạn của nó tính xong) — thì cùng phép so trùng bit PHẢI đỏ. Không đỏ ở đây là C
    xanh vô nghĩa (ô không bao giờ được đọc, hoặc phép so mù)."""
    from retouch import wrinkle
    s = pipeline.Session(ANH, KHO).warm()
    moi = pipeline.Session(ANH, KHO).warm()
    pB = _keo("mau", 2)
    ref_b = _dung(moi, pB)
    q = dataclasses.replace(copy.deepcopy(pB), pipeline_version=pipeline.pipeline_version_of(pB))
    do_dang = np.full(s.bgr.shape, 0.5, np.float32)          # «nửa chừng»: mảng chưa qua các bước sau
    geom, _portrait = pipeline._claim_frame_caches(s)
    geom.put(q, do_dang, pending=False, moc=wrinkle.lama_moc(), token=s._token_cho(q))
    assert not np.array_equal(_dung(s, pB), ref_b), "ô ghi dở KHÔNG bị bắt — phép thử C mù"


# ───────────────────────────────────────────────────── D · đường thật + route + cờ /health

@can_anh
def test_render_preview_the_he_bi_cat_va_luot_sau_khong_dinh():
    body = dataclasses.asdict(_keo("mau", 5))
    goc = pipeline._render_preview_than

    def _huy_ngay(*a, **kw):                    # lệnh huỷ tới NGAY sau khi lượt ghi sổ — tất định
        huy_preview.huy(9)
        return goc(*a, **kw)

    with patch.object(pipeline, "_render_preview_than", _huy_ngay):
        with pytest.raises(pipeline.Cancelled):
            pipeline.render_preview(str(ANH), body, KHO, the_he=9)
    assert huy_preview.so_dang_tinh() == 0 and getattr(pipeline._HUY_TLS, "co", None) is None
    # Lượt tới SAU lệnh huỷ (số lớn hơn, hoặc không số) chạy trọn.
    jpg, meta = pipeline.render_preview(str(ANH), body, KHO, the_he=10)
    assert jpg[:2] == b"\xff\xd8" and meta["faces"] >= 1
    jpg0, _ = pipeline.render_preview(str(ANH), body, KHO)
    assert jpg0 == jpg                           # cùng công thức, cùng phiên ⇒ cùng byte JPEG


def _post(port: int, path: str, body: dict) -> "tuple[int, dict, bytes]":
    c = HTTPConnection("127.0.0.1", port, timeout=60)
    raw = json.dumps(body).encode("utf-8")
    c.request("POST", path, body=raw, headers={"Content-Type": "application/json",
                                                 "Content-Length": str(len(raw))})
    r = c.getresponse()
    data = r.read()
    c.close()
    try:
        return r.status, json.loads(data or b"{}"), data
    except ValueError:
        return r.status, {}, data


@can_anh
def test_route_preview_huy_409_va_co_health():
    from server import service
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    body = dataclasses.asdict(_keo("da", 7))
    goc = pipeline._render_preview_than
    ket: dict = {}

    def _cho_lenh_huy(*a, **kw):                # lượt đứng ở ranh đầu tới khi lệnh huỷ HTTP về
        ket["da_ghi_so"].set()
        ket["cho"].wait(20)
        return goc(*a, **kw)

    try:
        c = HTTPConnection("127.0.0.1", port, timeout=10)
        c.request("GET", "/health")
        h = json.loads(c.getresponse().read())
        c.close()
        assert "previewHuy" in h["features"]
        assert _post(port, "/preview-huy", {})[0] == 400
        assert _post(port, "/preview-huy", {"theHe": 42})[:2] == (200, {"huy": 0})
        ket.update(da_ghi_so=threading.Event(), cho=threading.Event())
        with patch.object(pipeline, "_render_preview_than", _cho_lenh_huy):
            t = threading.Thread(target=lambda: ket.update(
                ra=_post(port, "/preview", {"path": str(ANH), "params": body, "maxSize": KHO, "theHe": 42})))
            t.start()
            assert ket["da_ghi_so"].wait(30)
            assert _post(port, "/preview-huy", {"theHe": 42})[:2] == (200, {"huy": 1})
            ket["cho"].set()
            t.join(60)
        st, js, _raw = ket["ra"]
        assert (st, js) == (409, {"huy": True})
        st, _js, raw = _post(port, "/preview", {"path": str(ANH), "params": body, "maxSize": KHO, "theHe": 43})
        assert st == 200 and raw[:2] == b"\xff\xd8"
    finally:
        httpd.shutdown()
        httpd.server_close()


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
