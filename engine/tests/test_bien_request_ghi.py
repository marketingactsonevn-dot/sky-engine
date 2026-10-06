# -*- coding: utf-8 -*-
"""
GATE ASTRA-AUD-005 (06/09/2026) — MỘT TRANG WEB LẠ KHÔNG ĐƯỢC GHI GÌ VÀO ENGINE.

VÌ SAO CÓ FILE NÀY — SỐ ĐO, KHÔNG PHẢI SUY LUẬN TỪ CORS
───────────────────────────────────────────────────────
Engine nghe ở `127.0.0.1` với cổng do hệ điều hành cấp. Header CORS đặt ở `_send()` chỉ nói
trình duyệt có được **ĐỌC PHẢN HỒI** không — lúc dòng header ấy chạy thì handler đã ghi file
xong rồi. Một `POST` kèm `Content-Type: text/plain` là "simple request": trình duyệt gửi
thẳng, **không** hỏi preflight, nên `do_OPTIONS` không bao giờ được hỏi ý kiến.

ĐÃ ĐO NGÀY 06/09, không phải đọc source rồi đoán — Chrome 152 trên macOS 27, trang `file://`,
engine THẬT ở `127.0.0.1:8977`, hai lượt `fetch` tới `POST /presets`:

    nhánh mode:'no-cors'  → trang nhận `opaque:0`
    nhánh CORS mặc định   → trang nhận `TypeError: Failed to fetch`
    ĐĨA                   → CẢ HAI file preset đã được ghi

Trang không đọc được một byte nào của phản hồi, và vẫn ghi được hai file. Đó chính xác là
khoảng cách giữa «chặn đọc» và «chặn tác dụng phụ».

BỘ KIỂM NÀY dựng `ThreadingHTTPServer` thật với `service.Handler` (cùng khuôn
`test_keepalive_body.py`) rồi nhìn ĐĨA, không nhìn mã trạng thái — vì mã trạng thái chính là
thứ đã đánh lừa: request bị chặn đọc vẫn trả 200 và vẫn ghi.

ĐỐI CHỨNG DƯƠNG đi kèm ở mọi khối: `Origin: tauri://localhost` (vỏ app), `http://localhost:5174`
(dev), và KHÔNG có header `Origin` (curl / chính bộ kiểm này) phải ghi được như thường. Một bản
vá siết quá tay sẽ đỏ ở đó chứ không im lặng làm gãy app.

Chạy:  engine/.venv/bin/python -m pytest tests/test_bien_request_ghi.py -q     (~2 s)
"""
from __future__ import annotations

import json
import re
import socket
import sys
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

_ENGINE = Path(__file__).resolve().parents[1]
for _p in (str(_ENGINE), str(_ENGINE / "server")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from server import service  # noqa: E402

_TRANG_THAI = re.compile(rb"HTTP/1\.[01] ([0-9]{3})")

#: Đúng những origin mà một TRANG WEB có thể mang. Trình duyệt tự đặt header này, JS không ghi
#: đè được — nên danh sách này là danh sách kẻ tấn công thật sự gửi được.
ORIGIN_LA = [
    "https://trang-la.example",
    "http://trang-la.example",
    "https://127.0.0.1.trang-la.example",     # tên trông giống loopback, KHÔNG phải loopback
    "https://localhost.trang-la.example",
    "null",                                   # trang file:// — CHÍNH cái đã ghi được khi đo
]

#: Client hợp lệ. `None` = không gửi header `Origin` (curl, CLI, bộ kiểm, tiến trình cha).
ORIGIN_HOP_LE = [
    None,
    "tauri://localhost",
    "http://localhost:5174",
    "http://127.0.0.1:5174",
    "http://tauri.localhost",                 # vỏ webview trên nền dùng http://*.localhost
]


@pytest.fixture()
def engine(tmp_path, monkeypatch):
    """Engine thật, cổng 0, preset ghi vào `tmp_path` — không đụng preset của Đại ca."""
    monkeypatch.setattr(service, "_CONFIG_ROOT", tmp_path, raising=False)
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        yield httpd.server_address[1], tmp_path / "presets"
    finally:
        httpd.shutdown()
        httpd.server_close()


def _goi(cong: int, method: str, duong: str, than: bytes, origin: str | None) -> int:
    """Gửi ĐÚNG cái request mà trình duyệt gửi được không cần preflight. Trả mã trạng thái."""
    dong = [f"{method} {duong} HTTP/1.1", "Host: 127.0.0.1",
            "Content-Type: text/plain;charset=UTF-8", f"Content-Length: {len(than)}"]
    if origin is not None:
        dong.insert(2, f"Origin: {origin}")
    raw = ("\r\n".join(dong) + "\r\n\r\n").encode() + than

    s = socket.create_connection(("127.0.0.1", cong), timeout=5)
    s.sendall(raw)
    buf = b""
    try:
        while b"\r\n\r\n" not in buf or not buf.rstrip().endswith(b"}"):
            manh = s.recv(1 << 16)
            if not manh:
                break
            buf += manh
    except socket.timeout:                                       # pragma: no cover
        pass
    s.close()
    tim = _TRANG_THAI.search(buf)
    assert tim, f"không nhận được dòng trạng thái nào: {buf[:200]!r}"
    return int(tim.group(1))


def _than_preset(ten: str, muc: str = "color") -> bytes:
    return json.dumps({"section": muc, "name": ten, "values": {"a": 1}}).encode()


@pytest.mark.parametrize("origin", ORIGIN_LA)
def test_origin_la_khong_ghi_duoc_preset(engine, origin):
    """Điều kiện ĐÃ ĐO ở Chrome: simple request `text/plain` phải chết TRƯỚC khi chạm đĩa."""
    cong, thu_muc_preset = engine
    ma = _goi(cong, "POST", "/presets", _than_preset("PHAI-KHONG-CO"), origin)
    assert ma == 403, f"origin {origin!r} nhận {ma}, phải là 403"
    assert not list(thu_muc_preset.rglob("*.json")), (
        f"origin {origin!r} bị từ chối mà preset VẪN được ghi — chặn sau tác dụng phụ là không chặn"
    )


@pytest.mark.parametrize("origin", ORIGIN_HOP_LE)
def test_client_hop_le_van_ghi_duoc(engine, origin):
    """ĐỐI CHỨNG DƯƠNG — siết quá tay là đỏ ở đây, không phải im lặng làm gãy app."""
    cong, thu_muc_preset = engine
    ma = _goi(cong, "POST", "/presets", _than_preset("PHAI-CO"), origin)
    assert ma == 200, f"client hợp lệ {origin!r} bị chặn ({ma}) — bản vá đang làm gãy app"
    assert list(thu_muc_preset.rglob("*.json")), f"{origin!r} trả 200 mà không ghi gì"


def test_ghi_de_preset_dang_co_cung_bi_chan(engine):
    """Không chỉ TẠO — phá một preset Đại ca đã lưu cũng phải chết ở cửa."""
    cong, thu_muc_preset = engine
    assert _goi(cong, "POST", "/presets", _than_preset("CUA-DAI-CA"), "tauri://localhost") == 200
    (goc,) = list(thu_muc_preset.rglob("*.json"))
    truoc = goc.read_bytes()

    than = json.dumps({"section": "color", "name": "CUA-DAI-CA",
                       "values": {"da_bi_pha": True}}).encode()
    assert _goi(cong, "POST", "/presets", than, "https://trang-la.example") == 403
    assert goc.read_bytes() == truoc, "preset đang có đã bị trang lạ ghi đè"


@pytest.mark.parametrize("method,duong", [("PUT", "/tuning"), ("DELETE", "/presets"),
                                          ("POST", "/import"), ("POST", "/browse")])
def test_moi_method_doi_du_lieu_deu_qua_cung_mot_cua(engine, method, duong):
    """Cửa đặt ở `_route`, nên nó phủ MỌI route đổi dữ liệu — kể cả route thêm sau này."""
    cong, _ = engine
    assert _goi(cong, method, duong, b'{"x":1}', "https://trang-la.example") == 403


def test_get_va_health_khong_bi_sieu(engine):
    """GET không đổi gì và không có ACAO thì trang lạ cũng không đọc được — đừng chặn thừa."""
    cong, _ = engine
    s = socket.create_connection(("127.0.0.1", cong), timeout=5)
    s.sendall(b"GET /health HTTP/1.1\r\nHost: x\r\nConnection: close\r\n"
              b"Origin: https://trang-la.example\r\n\r\n")
    buf = s.recv(1 << 16)
    s.close()
    assert _TRANG_THAI.search(buf).group(1) == b"200"


def test_preflight_van_tra_loi_binh_thuong(engine):
    """OPTIONS không đi qua `_route`; chặn nó là gãy mọi header tuỳ biến của chính app."""
    cong, _ = engine
    s = socket.create_connection(("127.0.0.1", cong), timeout=5)
    s.sendall(b"OPTIONS /presets HTTP/1.1\r\nHost: x\r\nConnection: close\r\n"
              b"Origin: tauri://localhost\r\nAccess-Control-Request-Method: POST\r\n\r\n")
    buf = s.recv(1 << 16)
    s.close()
    assert _TRANG_THAI.search(buf).group(1) == b"204"


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
