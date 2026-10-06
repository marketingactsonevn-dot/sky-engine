#!/usr/bin/env python3
"""
`render_file` READS `photo["params"]`, NOT `settings["params"]` — §B-29 of `docs/BAY-RETOUCH.md`.

    engine/.venv/bin/python -m pytest engine/tests/test_params_theo_anh.py -q

Bẫy ghi: nhét tham số vào `settings` (của cả lô) thay vì `photo` (của từng ảnh) thì cả lô xuất ra
Y HỆT ảnh gốc và không một lỗi nào được ném — «chỗ dễ sai nhất của toàn bộ API, phải có phép thử
khẳng định đúng điều này». Tới 24/09 không phép nào khẳng định nó (lượt soát 444 mục). Đây là phép ấy,
trên PIXEL của file xuất thật (ảnh dựng tay, không mặt, không cần model nặng):

  1. `photo.params` CÓ tác dụng — file ra khác file không params (đối chứng dương: công thức thử nhìn
     thấy được, nên vế 2 trùng bit không phải vì công thức vô hình);
  2. `settings.params` KHÔNG có tác dụng — file ra trùng từng byte file không params, không ném lỗi;
  3. có cả hai thì `photo.params` thắng trọn — `settings.params` không được trộn vào.

TẦNG SERVICE (`TAY-A19`, Codex chốt 26/09 theo quyền Boss giao): `POST /jobs` gặp khoá `settings.params` ⇒ 400 chỉ về
`photos[i].params` — lỗi hết im lặng. Hợp đồng `render_file` ở trên GIỮ NGUYÊN (vế 2 vẫn đúng); phép
`test_post_jobs_tu_choi_settings_params` canh tầng service, kèm đối chứng âm: cùng thân bỏ khoá
`params` thì đi qua cửa ấy (tới kiểm `exifOut` cố ý sai đứng sau — không job nào được xếp hàng).

Đối chứng dương đo khi dựng (sửa đúng dòng `RetouchParams.from_dict(photo.get("params") or {})`):
`photo.get("params") or settings.get("params")` ⇒ vế 2 đỏ; `settings.get("params") or
photo.get("params")` ⇒ vế 2 đỏ; bỏ hẳn params (`from_dict({})`) ⇒ vế 1 đỏ.
"""
from __future__ import annotations

import hashlib
import json
import sys
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[1]
for _p in (str(ENGINE), str(ENGINE / "server")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import service  # noqa: E402
from retouch import core, pipeline  # noqa: E402

#: Công thức thử: màu thuần (không cần mặt) và đủ mạnh để đổi mọi pixel của ảnh dựng tay.
P = {"color": {"exposure": 0.6, "temperature": 20.0}}
#: Công thức thứ hai, KHÁC `P` — dùng ở vế 3 để thấy nếu nó bị trộn vào.
P_KHAC = {"color": {"exposure": -0.8, "contrast": 40.0}}


@pytest.fixture(scope="module")
def nguon(tmp_path_factory) -> Path:
    y, x = np.mgrid[0:120, 0:160]
    bgr = np.stack([(x * 255 // 159), (y * 255 // 119), ((x + y) * 255 // 278)], -1).astype(np.uint8)
    bgr[:40, :50] = (40, 60, 200)
    f = tmp_path_factory.mktemp("params_theo_anh") / "nguon.png"
    assert core.imwrite(f, bgr)
    return f


def _xuat(nguon: Path, thu_muc: Path, photo_params=None, settings_params=None) -> str:
    photo = {"path": str(nguon), "outName": "ra"}
    if photo_params is not None:
        photo["params"] = photo_params
    settings = {"outputDir": str(thu_muc), "format": "png"}
    if settings_params is not None:
        settings["params"] = settings_params
    r = pipeline.render_file(photo, settings)
    return hashlib.sha256(Path(r["output"]).read_bytes()).hexdigest()


def test_params_di_theo_anh_khong_theo_lo(nguon, tmp_path):
    goc = _xuat(nguon, tmp_path / "goc")
    theo_anh = _xuat(nguon, tmp_path / "theo_anh", photo_params=P)
    theo_lo = _xuat(nguon, tmp_path / "theo_lo", settings_params=P)
    ca_hai = _xuat(nguon, tmp_path / "ca_hai", photo_params=P, settings_params=P_KHAC)

    assert theo_anh != goc, "photo.params không đổi được file xuất — công thức thử vô hình, phép vô nghĩa"
    assert theo_lo == goc, "settings.params ĐÃ có tác dụng — render_file đọc tham số từ settings của cả lô"
    assert ca_hai == theo_anh, "settings.params bị trộn vào photo.params"



def _post_jobs(body: dict) -> tuple[int, dict]:
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    th = threading.Thread(target=httpd.serve_forever, daemon=True)
    th.start()
    try:
        req = urllib.request.Request(f"http://127.0.0.1:{httpd.server_address[1]}/jobs",
                                     data=json.dumps(body).encode(), method="POST",
                                     headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status, json.loads(r.read() or b"{}")
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b"{}")
    finally:
        httpd.shutdown()
        httpd.server_close()


def test_post_jobs_tu_choi_settings_params(nguon, tmp_path):
    photos = [{"path": str(nguon), "outName": "ra", "params": P}]
    # `exifOut` sai CỐ Ý: đi qua được cửa `settings.params` thì dừng ở cửa này ⇒ không job nào chạy.
    settings = {"outputDir": str(tmp_path), "format": "png", "exifOut": "khong-hop-le"}

    code, j = _post_jobs({"apiVersion": "1", "photos": photos, "settings": {**settings, "params": P_KHAC}})
    assert code == 400, j
    assert "settings.params" in j["error"] and "photos[i].params" in j["error"], j

    # Đối chứng âm: bỏ đúng khoá `params` ⇒ cửa ấy không chặn nữa, 400 là của `exifOut`.
    code, j = _post_jobs({"apiVersion": "1", "photos": photos, "settings": settings})
    assert code == 400 and "exifOut" in j["error"] and "params" not in j["error"], j


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
