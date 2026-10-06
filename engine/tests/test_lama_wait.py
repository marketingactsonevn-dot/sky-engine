# -*- coding: utf-8 -*-
"""
CORE-01 (18/09) — ĐẨY «LaMa XONG» thay cho hỏi-mỗi-400-ms: `wrinkle.cho_lama_moc` + route `GET /lama-wait`,
và lượt hỏi-lại trúng ô «đang treo» KHÔNG gửi ảnh (`khongDoi`).

Không chạy LaMa, không mở ảnh: số-đời được tăng bằng chính `wrinkle.tang_lama_moc()` (đúng hàm hai trạm nền
gọi khi ghi memo xong). Thời gian chỉ dùng làm TRẦN («phải về TRƯỚC hạn ngủ»), không so mili-giây tuyệt đối.

  1. số-đời đã vượt ⇒ về ngay; chưa vượt ⇒ ngủ đủ hạn rồi về với `changed=False`;
  2. trạm nền tăng số-đời GIỮA lúc ngủ ⇒ người chờ được đánh thức sớm (đối chứng: bản hỏi-400-ms không có đường này);
  3. người chờ KHÔNG cầm khoá trạm: `tang_lama_moc` (cần `_TRAM.lock`) chạy xong trong lúc có người đang ngủ;
  4. route thật trên `ThreadingHTTPServer`: JSON `{moc, changed}`, tham số hỏng → 400, hạn bị kẹp trần;
  5. `render_preview`: `lamaMoc` = số-đời TRƯỚC khi dựng; `hoi_lama` + treo + trúng ô Geom ⇒ thân rỗng + `khongDoi`.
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

import numpy as np
import pytest

_ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(_ENGINE))
sys.path.insert(0, str(_ENGINE / "server"))

from retouch import pipeline, wrinkle  # noqa: E402


def test_da_vuot_thi_ve_ngay_chua_vuot_thi_het_han():
    moc = wrinkle.lama_moc()
    t0 = time.monotonic()
    assert wrinkle.cho_lama_moc(moc - 1, 5.0) == moc
    assert time.monotonic() - t0 < 1.0, "số-đời đã vượt mà vẫn ngủ"
    t0 = time.monotonic()
    assert wrinkle.cho_lama_moc(moc, 0.15) == moc
    assert 0.1 <= time.monotonic() - t0 < 2.0


def test_tram_nen_xong_thi_danh_thuc_som_va_khong_cam_khoa_tram():
    moc = wrinkle.lama_moc()
    kq: dict[str, float] = {}

    def cho():
        t0 = time.monotonic()
        kq["moc"] = wrinkle.cho_lama_moc(moc, 8.0)
        kq["giay"] = time.monotonic() - t0

    th = threading.Thread(target=cho, daemon=True)
    th.start()
    time.sleep(0.2)                                   # người chờ đã vào `wait()`
    assert th.is_alive(), "chưa có gì xong mà người chờ đã về"
    # Khoá trạm PHẢI lấy được trong lúc có người ngủ — người chờ cầm nó là render + worker đứng hết.
    assert wrinkle._TRAM.lock.acquire(timeout=1.0), "người chờ đang cầm khoá trạm"
    wrinkle._TRAM.lock.release()
    wrinkle.tang_lama_moc()                           # đúng lời gọi của worker nền sau khi ghi memo
    th.join(3.0)
    assert not th.is_alive(), "tăng số-đời mà người chờ không dậy"
    assert kq["moc"] == moc + 1
    assert kq["giay"] < 4.0, f"dậy muộn {kq['giay']:.2f} s — gần hạn 8 s tức là KHÔNG được đánh thức"


@pytest.fixture
def may_chu():
    from server import service
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    th = threading.Thread(target=httpd.serve_forever, daemon=True)
    th.start()
    try:
        yield f"http://127.0.0.1:{httpd.server_address[1]}"
    finally:
        httpd.shutdown()
        httpd.server_close()


def _get(url: str) -> tuple[int, dict]:
    try:
        with urllib.request.urlopen(url, timeout=10) as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode("utf-8"))


def test_route_lama_wait(may_chu):
    moc = wrinkle.lama_moc()
    code, tra = _get(f"{may_chu}/lama-wait?moc={moc - 1}&timeoutMs=4000")
    assert code == 200 and tra["changed"] is True and tra["moc"] == moc and tra["waitedMs"] < 1000
    code, tra = _get(f"{may_chu}/lama-wait?moc={moc}&timeoutMs=120")
    assert code == 200 and tra["changed"] is False and tra["moc"] == moc
    code, tra = _get(f"{may_chu}/lama-wait?moc=abc")
    assert code == 400 and "error" in tra
    # Đánh thức QUA route: một luồng ngủ trên HTTP, luồng kia đóng vai worker nền.
    kq: dict = {}
    th = threading.Thread(target=lambda: kq.update(tra=_get(f"{may_chu}/lama-wait?moc={moc}&timeoutMs=5000")),
                          daemon=True)
    t0 = time.monotonic()
    th.start()
    time.sleep(0.2)
    wrinkle.tang_lama_moc()
    th.join(4.0)
    assert not th.is_alive() and kq["tra"][1]["changed"] is True and kq["tra"][1]["moc"] == moc + 1
    assert time.monotonic() - t0 < 4.0
    # Trong lúc một lượt chờ đang ngủ, route khác vẫn trả lời (mỗi request một luồng, không khoá chung).
    th2 = threading.Thread(target=lambda: _get(f"{may_chu}/lama-wait?moc={moc + 1}&timeoutMs=1500"), daemon=True)
    th2.start()
    time.sleep(0.1)
    t1 = time.monotonic()
    code, _ = _get(f"{may_chu}/lama-wait?moc={moc - 5}&timeoutMs=10")
    assert code == 200 and time.monotonic() - t1 < 1.0
    th2.join(4.0)


def test_han_cho_bi_kep_tran(may_chu, monkeypatch):
    from server import service
    monkeypatch.setattr(service.Handler, "_LAMA_WAIT_TRAN_MS", 150)
    moc = wrinkle.lama_moc()
    t0 = time.monotonic()
    code, tra = _get(f"{may_chu}/lama-wait?moc={moc}&timeoutMs=600000")
    assert code == 200 and tra["changed"] is False
    assert time.monotonic() - t0 < 3.0, "hạn app gửi không bị kẹp — một lượt chờ bị bỏ sẽ giữ luồng 10 phút"


class _PhienGia:
    """Phiên tối thiểu cho `_render_preview_than`: đủ thuộc tính nó đọc, `render` dựng cờ theo kịch bản."""

    def __init__(self, treo: bool, trung_geom: bool, tang_moc_giua_chung: bool = False):
        self.meta = {"width": 8, "height": 8, "scale": 1.0}
        self.faces = []
        self._portrait = type("O", (), {"hits": 0})()
        self._geom = type("O", (), {"hits": 0})()
        self._kep_mau: dict = {}           # CORE-01 · R2: sổ «kẹp do công thức» của phiên
        self._kich = (treo, trung_geom, tang_moc_giua_chung)
        self.da_ma_hoa = 0

    def render(self, p, skip_crop=False, khong_dem=False):
        treo, trung, tang = self._kich
        if tang:
            wrinkle.tang_lama_moc()                   # worker về GIỮA lúc dựng
        if treo:
            wrinkle.mark_lama_pending()
        if trung:
            self._geom.hits += 1
        return np.zeros((8, 8, 3), np.float32)

    def ma_jpeg(self, khung, quality=88):
        self.da_ma_hoa += 1
        return b"JPG"


@pytest.mark.parametrize("hoi, treo, trung, rong", [
    (True, True, True, True),       # hỏi lại · còn treo · trúng ô ⇒ KHÔNG gửi ảnh
    (False, True, True, False),     # khung thường trúng ô treo (mở lại ảnh) ⇒ vẫn gửi ảnh
    (True, False, True, False),     # hỏi lại mà LaMa đã về (hết treo) ⇒ gửi khung ghép
    (True, True, False, False),     # hỏi lại, còn treo nhưng TRẬT ô (ô bị đá/dựng lại) ⇒ pixel có thể khác ⇒ gửi
])
def test_hoi_lai_trung_o_treo_khong_gui_anh(monkeypatch, hoi, treo, trung, rong):
    ph = _PhienGia(treo, trung)
    monkeypatch.setattr(pipeline, "session_for", lambda *a, **k: ph)
    jpg, meta = pipeline.render_preview("/khong/can.jpg", {}, hoi_lama=hoi)
    assert meta["lamaPending"] is treo
    assert meta["khongDoi"] is rong
    assert (jpg == b"") is rong and ph.da_ma_hoa == (0 if rong else 1)


def test_lama_moc_trong_meta_la_so_TRUOC_khi_dung(monkeypatch):
    ph = _PhienGia(True, False, tang_moc_giua_chung=True)
    monkeypatch.setattr(pipeline, "session_for", lambda *a, **k: ph)
    truoc = wrinkle.lama_moc()
    _, meta = pipeline.render_preview("/khong/can.jpg", {})
    assert meta["lamaMoc"] == truoc, "meta khai số-đời SAU khi dựng: app sẽ ngủ chờ một lần tăng đã xảy ra"
    assert wrinkle.cho_lama_moc(meta["lamaMoc"], 5.0) == truoc + 1   # …và vì thế lượt chờ về NGAY


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
