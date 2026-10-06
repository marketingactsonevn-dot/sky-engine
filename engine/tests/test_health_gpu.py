# -*- coding: utf-8 -*-
"""
GATE /health «gpu» (24/08/2026) — GPU_LAST phải quan sát được TỪ NGOÀI tiến trình.

VÌ SAO: vá phiên 4 thay `except: pass` trần trong `masks._ellipse` bằng `GPU_LAST` + một dòng
WARNING, với mục tiêu tự khai «máy khách Metal hỏng trả 8,7× mãi mãi mà không ai biết». Nhưng
một dòng log trôi theo rotation, và ba khối chú thích (masks/reshape/color) hứa một mặt cắt
quan sát chưa từng tồn tại. Khối `gpu` của `GET /health` là mặt cắt đó: kỹ thuật viên `curl`
một phát là biết đường GPU nào vừa chạy và vì sao rơi về CPU — không cần mò log.

Ba phép đo, dựng `ThreadingHTTPServer` thật trong tiến trình (khuôn `test_keepalive_body.py`):

  1. `/health` có khối `gpu` đủ 5 trường: `xuat`/`mau` (hai cổng đang mở?) +
     `ellipseLast`/`mlsLast`/`colorLast` (lời khai lượt gần nhất, mỗi cái có `used`+`reason`).
  2. ĐỌC SỐNG, không phải ảnh chụp: ghi một ca hỏng GPU vào `masks.GPU_LAST` y như đường
     thật (`used=False, reason="loi:…"`) thì `/health` gọi lại phải hiện đúng ca đó.
  3. `/health` vẫn 200 và `gpu` không làm hỏng hợp đồng «trả lời được cả trên máy cài hỏng»
     — kiểm gián tiếp: khối gpu nằm trong try/except phía service, ở đây chỉ cần 200 + JSON.

Chạy:  engine/.venv/bin/python tests/test_health_gpu.py   (~2 s)
"""
from __future__ import annotations

import json
import sys
import threading
import time
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path

_ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(_ENGINE))
# service.py nạp `quyen_tcc`/`cors_policy` như module TOP-LEVEL (serve.py chạy với cwd/sys.path
# là engine/server) — thêm thư mục đó vào path y như lúc chạy thật.
sys.path.insert(0, str(_ENGINE / "server"))

from server import service  # noqa: E402
from retouch import masks   # noqa: E402


def _health(port: int) -> dict:
    c = HTTPConnection("127.0.0.1", port, timeout=10)
    c.request("GET", "/health")
    r = c.getresponse()
    body = r.read()
    c.close()
    assert r.status == 200, f"/health trả {r.status}: {body[:200]!r}"
    return json.loads(body)


def main() -> int:
    ok = True
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        # ── 1 · khối gpu đủ trường ───────────────────────────────────────────────────────
        t0 = time.time()
        try:
            h = _health(port)
            assert "gpu" in h, "/health thiếu khối «gpu» — ba chú thích GPU_LAST lại hứa suông"
            gpu = h["gpu"]
            # Trong venv của repo mọi module retouch nạp được — gpu=None ở đây nghĩa là khối
            # try bên service nuốt một lỗi thật, phải đỏ chứ không được lặng.
            assert isinstance(gpu, dict), f"gpu phải là dict trên máy dev, nhận {gpu!r}"
            for k in ("xuat", "mau", "ellipseLast", "mlsLast", "colorLast"):
                assert k in gpu, f"gpu thiếu trường {k}"
            assert isinstance(gpu["xuat"], bool) and isinstance(gpu["mau"], bool)
            for k in ("ellipseLast", "mlsLast", "colorLast"):
                assert set(gpu[k]) >= {"used", "reason"}, f"gpu[{k}] thiếu used/reason: {gpu[k]}"
            print(f"  ĐẠT  [khối] gpu đủ 5 trường  ({time.time() - t0:.1f}s)")
        except Exception as exc:  # noqa: BLE001 — runner phải báo đủ mọi case
            ok = False
            print(f"  HỎNG [khối] gpu đủ 5 trường: {type(exc).__name__}: {exc}")

        # ── 2 · đọc SỐNG: ca hỏng GPU phải hiện ra ──────────────────────────────────────
        t0 = time.time()
        truoc = dict(masks.GPU_LAST)
        try:
            # Ghi y như nhánh except của `masks._ellipse` khi Metal nổ — server cùng tiến
            # trình nên /health phải thấy NGAY, không qua một ảnh chụp nào.
            masks.GPU_LAST.update(used=False, reason="loi:RuntimeError")
            h2 = _health(port)
            el = h2["gpu"]["ellipseLast"]
            assert el["used"] is False and el["reason"] == "loi:RuntimeError", (
                f"/health không phản chiếu GPU_LAST vừa ghi: {el}")
            print(f"  ĐẠT  [sống] ca hỏng GPU hiện qua /health  ({time.time() - t0:.1f}s)")
        except Exception as exc:  # noqa: BLE001
            ok = False
            print(f"  HỎNG [sống] ca hỏng GPU hiện qua /health: {type(exc).__name__}: {exc}")
        finally:
            masks.GPU_LAST.clear()
            masks.GPU_LAST.update(truoc)
    finally:
        httpd.shutdown()
    print("=" * 72)
    print(("ĐẠT" if ok else "HỎNG") + " 2 case · 2 nhóm")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
