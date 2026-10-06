# -*- coding: utf-8 -*-
"""
GATE EN-04 (22/08/2026) — trả 400/413 TRƯỚC khi đọc body không được làm hỏng request KẾ
trên cùng kết nối keep-alive.

VÌ SAO: server là HTTP/1.1; hai endpoint body-thô (`/import`, `/design/layer`) và mọi POST tới
route không tồn tại từng `return self._err(...)` trước `rfile.read` → byte body còn trong socket
bị `http.server` parse thành request mới → `/health` (hay `/preview` của WKWebView tái dùng kết
nối) nhận «501 Unsupported method ('{"x":1}…')» HTML. Tái hiện 22/08 trên cổng 8978: đúng như vậy.
Sau sửa (`Handler._xa_body_con_lai` xả body trước khi trả lời, >200 MB thì `Connection: close`):
phản hồi 2 là `HTTP/1.1 200` JSON của /health.

Phép đo: dựng `ThreadingHTTPServer` thật trong tiến trình (cổng 0), gửi HAI request trong MỘT
lần `sendall` trên MỘT socket, đếm dòng trạng thái.

Chạy:  engine/.venv/bin/python tests/test_keepalive_body.py   (~2 s)
"""
from __future__ import annotations

import re
import socket
import sys
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

_ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(_ENGINE))
# service.py nạp `quyen_tcc`/`cors_policy` như module TOP-LEVEL (serve.py chạy với cwd/sys.path
# là engine/server) — thêm thư mục đó vào path y như lúc chạy thật.
sys.path.insert(0, str(_ENGINE / "server"))

from server import service  # noqa: E402

_ST = re.compile(rb"HTTP/1\.[01] [0-9]{3}[^\r\n]*")


def _hai_request(port: int, r1: bytes, r2: bytes) -> list[bytes]:
    s = socket.create_connection(("127.0.0.1", port))
    s.settimeout(4)
    s.sendall(r1 + r2)
    buf = b""
    try:
        while True:
            c = s.recv(1 << 16)
            if not c:
                break
            buf += c
            if len(_ST.findall(buf)) >= 2 and buf.endswith(b"}"):
                break
    except socket.timeout:
        pass
    s.close()
    return _ST.findall(buf)


def main() -> int:
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    port = httpd.server_address[1]
    th = threading.Thread(target=httpd.serve_forever, daemon=True)
    th.start()
    try:
        health = b"GET /health HTTP/1.1\r\nHost: x\r\n\r\n"

        body = b'{"x":1}' * 200
        r1 = (b"POST /import HTTP/1.1\r\nHost: x\r\nContent-Length: %d\r\n\r\n" % len(body)) + body
        got = _hai_request(port, r1, health)
        print("1 · /import thiếu X-Filename rồi /health →", [g[:40] for g in got])
        assert len(got) == 2, f"chỉ nhận {len(got)} phản hồi"
        assert got[0].startswith(b"HTTP/1.1 400") and got[1].startswith(b"HTTP/1.1 200"), got

        body2 = b'{"path": "/x.jpg"}'
        r3 = (b"POST /design/layer HTTP/1.1\r\nHost: x\r\nContent-Length: %d\r\n\r\n" % len(body2)) + body2
        got = _hai_request(port, r3, health)
        print("2 · /design/layer thiếu id rồi /health →", [g[:40] for g in got])
        assert len(got) == 2 and got[0].startswith(b"HTTP/1.1 400") and got[1].startswith(b"HTTP/1.1 200"), got

        r5 = (b"POST /khong-co-route HTTP/1.1\r\nHost: x\r\nContent-Length: %d\r\n\r\n"
              % len(body)) + body
        got = _hai_request(port, r5, health)
        print("3 · POST route không tồn tại rồi /health →", [g[:40] for g in got])
        # Route lạ bị từ chối 404 TRƯỚC khi ai đọc body — body ấy vẫn phải được xả hết để /health kế
        # tiếp trên cùng kết nối trả lời đúng (cùng cửa `_xa_body_con_lai` với hai ca trên).
        assert len(got) == 2 and got[0].startswith(b"HTTP/1.1 404") and got[1].startswith(b"HTTP/1.1 200"), got

        # 413 khai 300 MB: KHÔNG được đọc 300 MB — server phải đóng kết nối ngay sau phản hồi
        # (client thấy đúng một phản hồi 413 rồi EOF, không 501, không treo).
        big = 300 * 1024 * 1024
        r4 = (b"POST /import HTTP/1.1\r\nHost: x\r\nX-Filename: a.jpg\r\nContent-Length: %d\r\n\r\n"
              % big) + b"\0" * 4096
        got = _hai_request(port, r4, health)
        print("4 · /import 413 (khai 300 MB) rồi /health →", [g[:40] for g in got])
        assert got and got[0].startswith(b"HTTP/1.1 413"), got
        assert not any(g.startswith(b"HTTP/1.1 501") or g.startswith(b"HTTP/1.1 400") for g in got[1:]), got
        print("ĐẠT — body chưa đọc không rò sang request kế")
        return 0
    finally:
        httpd.shutdown()
        httpd.server_close()


if __name__ == "__main__":
    raise SystemExit(main())
