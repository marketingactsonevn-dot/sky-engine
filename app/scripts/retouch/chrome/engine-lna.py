# -*- coding: utf-8 -*-
"""
BIA CHO PHÉP ĐO LNA — dựng ĐÚNG engine thật rồi đứng yên cho trình duyệt bắn.

    engine/.venv/bin/python app/scripts/retouch/chrome/engine-lna.py
    LNA_TAT_CUA=1 …                 ← ĐỐI CHỨNG ĐỎ: tháo cửa ghi, xem trình duyệt có tự chặn không

VÌ SAO KHÔNG DÙNG MỘT SERVER GIẢ CHO NHANH
──────────────────────────────────────────
Thứ đang đo là «một trang https công cộng có ghi được vào engine không». Một server giả sẽ đo
đúng cái server giả ấy. Ở đây dựng `service.Handler` THẬT trong `ThreadingHTTPServer` — cùng
khuôn `engine/tests/test_bien_request_ghi.py` — nên `_route`, cửa `duoc_doi_du_lieu`, `_send`,
`_presets_post` đều là mã đang chạy trong bản cài, không phải bản mô phỏng.

`_CONFIG_ROOT` bị trỏ vào một thư mục tạm TRƯỚC khi có request đầu tiên: preset của Boss không
được phép là bãi đáp của một phép đo, và phép đo cần một thư mục rỗng để «có file mới = có ghi»
là một câu trả lời sạch.

CỔNG LÀ 0 (hệ cấp): §L-11 — mọi mũi đo chạy cổng riêng, không cướp cổng của bản dev Boss đang mở.

DÒNG HỢP ĐỒNG ra stdout, người lái đọc đúng dòng này:

    LNA_ENGINE_READY <cổng> <thư mục preset>

Mọi dòng log khác của engine (kể cả `CẢNH BÁO: chặn POST /presets từ origin lạ …`) cũng đi ra
stdout theo `nhatky.py`, nên người lái vừa đếm file trên ĐĨA vừa đọc được engine đã nói gì.
"""
from __future__ import annotations

import os
import sys
import tempfile
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

_ENGINE = Path(__file__).resolve().parents[4] / "engine"
for _p in (str(_ENGINE), str(_ENGINE / "server")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from server import service  # noqa: E402

# Thư mục preset RIÊNG mỗi lượt. `_CONFIG_ROOT` là biến module đọc-một-lần trong `_config_root()`,
# nên đặt ở đây là đặt trước mọi request — đúng cách `test_bien_request_ghi.py` làm.
_TMP = Path(tempfile.mkdtemp(prefix="do-lna-preset-"))
service._CONFIG_ROOT = _TMP

# ═════════════════════════════════════════════════════════════════════════════════════════════
# ĐỐI CHỨNG ĐỎ — THÁO CỬA GHI (LNA_TAT_CUA=1)
# ═════════════════════════════════════════════════════════════════════════════════════════════
# Không có nhánh này thì lượt đo https chỉ trả lời được «không có file nào được ghi», mà câu ấy
# có HAI nguyên nhân khác hẳn nhau: (a) trình duyệt chặn từ đầu, (b) cửa `duoc_doi_du_lieu` chặn.
# Tháo cửa rồi bắn lại đúng phát đạn ấy thì hai nguyên nhân tách ra: còn 0 file ⇒ chính trình
# duyệt chặn; có file ⇒ trình duyệt CHO qua và cửa của mình là thứ duy nhất đứng giữa.
if os.environ.get("LNA_TAT_CUA") == "1":
    service.duoc_doi_du_lieu = lambda origin: True     # type: ignore[assignment]
    print("[bia] LNA_TAT_CUA=1 — CỬA GHI ĐÃ THÁO (đối chứng đỏ)", flush=True)

httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
print(f"LNA_ENGINE_READY {httpd.server_address[1]} {_TMP}", flush=True)
threading.Thread(target=httpd.serve_forever, daemon=True).start()
try:
    threading.Event().wait()
except KeyboardInterrupt:      # pragma: no cover — người lái giết bằng SIGKILL là chuyện thường
    pass
