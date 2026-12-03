#!/usr/bin/env python3
"""
R1 (26/09) — GHÉP DANH TÍNH MẶT QUA LẦN NÂNG CÔNG THỨC (`retouch/ghep_mat.py`, route `POST /faces/match`).

  A · Ảnh ghép 6 mặt FFHQ (cùng ảnh `test_recipe7`): luật cũ bỏ mặt IPD lớn nhất ⇒ mặt cũ 0/1/2 là mặt mới 1/2/3, mặt cũ
      3 RƠI («mat»). Đối chứng dương: giữ nguyên chỉ số (hành vi trước R1) trỏ SAI người ở cả bốn mặt.
  B · Ảnh một mặt: hai luật ⇒ ánh xạ đồng nhất.
  C · Ca mơ hồ / mất tổng hợp: hai mặt mới sát nhau ⇒ «mo_ho»; hai mặt cũ cùng trỏ một mặt mới ⇒ cả hai «mo_ho»; lệch
      0,3 IPD ⇒ «mat», lệch 0,1 ⇒ ghép (đối chứng hai phía của biên).
  D · Route HTTP thật trả đúng khối A; thiếu path / số rác ⇒ 400.

Chạy:  cd engine && .venv/bin/python -m pytest tests/test_ghep_mat.py -q
"""
from __future__ import annotations

import json
import sys
import threading
import urllib.error
import urllib.request
from pathlib import Path
from types import SimpleNamespace

import cv2
import numpy as np

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))
sys.path.insert(0, str(ENGINE / "tests"))

from retouch import ghep_mat  # noqa: E402
from test_recipe7 import MOT_MAT, _can_ffhq, _ffhq, _ghep_sau_mat  # noqa: E402,F401


def _mat(x: float, y: float, ipd: float = 100.0) -> SimpleNamespace:
    return SimpleNamespace(eye_r=np.array([x, y]), eye_l=np.array([x + ipd, y]), ipd=ipd)


@_can_ffhq
def test_sau_mat_ghep_theo_nguoi(tmp_path):
    from retouch import pipeline
    anh = tmp_path / "sau_mat.jpg"
    assert cv2.imwrite(str(anh), _ghep_sau_mat())
    kq = ghep_mat.ghep_theo_anh(anh, 6, 7)
    print(f"\n  ghép 6 → 7: {kq}")
    assert kq == {"cu": 4, "moi": 4, "ghep": [1, 2, 3, None], "lyDo": [None, None, None, "mat"]}, kq
    t = pipeline._tuning()
    cu = pipeline.faces_at(anh, pipeline.FACE_DETECT_PX, t, sap_truoc_cat=False)
    moi = pipeline.faces_at(anh, pipeline.FACE_DETECT_PX, t, sap_truoc_cat=True)
    # Cùng NGƯỜI: IPD trùng đúng từng mặt đã ghép.
    for i, j in enumerate(kq["ghep"]):
        if j is not None:
            assert abs(cu[i].ipd - moi[j].ipd) < 1e-3, (i, j, cu[i].ipd, moi[j].ipd)
    # Đối chứng dương: giữ chỉ số (trước R1) trỏ người KHÁC ở cả bốn vị trí.
    assert all(abs(cu[i].ipd - moi[i].ipd) > 0.1 for i in range(4)), [(c.ipd, m.ipd) for c, m in zip(cu, moi)]
    # Chiều ngược (⌘Z không gọi route, nhưng hàm phải đối xứng): 7 → 6 ⇒ mặt lớn nhất rơi.
    assert ghep_mat.ghep_theo_anh(anh, 7, 6)["ghep"] == [None, 0, 1, 2]


@_can_ffhq
def test_son_rieng_o_nguyen_nguoi_sau_khi_nang(tmp_path):
    """Nghiệm thu bằng PIXEL: son riêng mặt cũ 0 (bản 6) và son riêng mặt đã GHÉP (bản 7) tô cùng một người; giữ chỉ số
    cũ (hành vi trước R1) tô người khác — đối chứng dương. Vị trí = trọng tâm vùng đổi màu so với cùng bản không son."""
    from retouch import pipeline
    anh = tmp_path / "sau_mat.jpg"
    assert cv2.imwrite(str(anh), _ghep_sau_mat())
    j = ghep_mat.ghep_theo_anh(anh, 6, 7)["ghep"][0]
    bo = lambda i: {"faces": [{"index": i, "lips": {"amount": 100.0, "color": [0.05, 0.05, 0.95]}}]}  # noqa: E731

    def tam(ban: int, makeup: dict | None) -> np.ndarray:
        def ve(p: dict) -> np.ndarray:
            b, _ = pipeline.render_preview(str(anh), {"pipeline_version": ban, **p}, max_size=768)
            return cv2.imdecode(np.frombuffer(b, np.uint8), cv2.IMREAD_COLOR).astype(np.int16)
        d = np.abs(ve({"makeup": makeup}) - ve({})).max(axis=2) > 12
        yx = np.argwhere(d)
        assert len(yx) > 30, f"bản {ban}: son không để lại vết ({len(yx)} px)"
        return yx.mean(axis=0)

    try:
        cu = tam(6, bo(0))
        moi = tam(7, bo(j))
        giu_so = tam(7, bo(0))
    finally:
        pipeline.drop_sessions()
    print(f"\n  tâm son: bản 6 mặt 0 {cu.round()} · bản 7 mặt {j} {moi.round()} · bản 7 giữ số 0 {giu_so.round()}")
    assert np.linalg.norm(cu - moi) < 10, (cu, moi)
    assert np.linalg.norm(cu - giu_so) > 100, (cu, giu_so)


def test_mot_mat_dong_nhat():
    assert ghep_mat.ghep_theo_anh(MOT_MAT, 1, 7) == {"cu": 1, "moi": 1, "ghep": [0], "lyDo": [None]}


def test_mo_ho_va_bien():
    a, b = _mat(0, 0), _mat(1000, 0)
    assert ghep_mat.ghep([a, b], [b, a]) == [(1, None), (0, None)]              # đảo thứ tự ⇒ theo người
    assert ghep_mat.ghep([a], [_mat(10, 0)]) == [(0, None)]                     # lệch 0,1 IPD ⇒ cùng người
    assert ghep_mat.ghep([a], [_mat(30, 0)]) == [(None, "mat")]                 # lệch 0,3 IPD ⇒ không ghép
    assert ghep_mat.ghep([a], [_mat(5, 0), _mat(40, 0)]) == [(None, "mo_ho")]   # hai ứng viên trong 0,5 IPD
    assert ghep_mat.ghep([a], [_mat(5, 0), _mat(60, 0)]) == [(0, None)]         # … ngoài 0,5 IPD ⇒ ghép (đối chứng)
    assert ghep_mat.ghep([a, _mat(8, 0)], [_mat(4, 0)]) == [(None, "mo_ho")] * 2  # hai cũ → một mới
    assert ghep_mat.ghep([a], []) == [(None, "mat")]


@_can_ffhq
def test_route_http(tmp_path):
    from http.server import ThreadingHTTPServer
    sys.path.insert(0, str(ENGINE / "server"))
    from server import service

    anh = tmp_path / "sau_mat.jpg"
    assert cv2.imwrite(str(anh), _ghep_sau_mat())
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{httpd.server_address[1]}"

    def goi(body: dict) -> tuple[int, dict]:
        req = urllib.request.Request(f"{base}/faces/match", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, {}

    try:
        assert goi({"path": str(anh), "from": 6, "to": 7}) == (200, {"cu": 4, "moi": 4, "ghep": [1, 2, 3, None],
                                                                     "lyDo": [None, None, None, "mat"]})
        assert goi({"from": 6, "to": 7})[0] == 400
        assert goi({"path": str(anh), "from": "rác", "to": 7})[0] == 400
    finally:
        httpd.shutdown()
        httpd.server_close()


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
