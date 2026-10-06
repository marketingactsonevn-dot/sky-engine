#!/usr/bin/env python3
"""
HỘP MẶT TRÊN MỘT KHUNG CHO KEN BURNS (HM-AI-07) — `retouch/mat_khung.py` + route `/mat-khung`.

Năm lời hứa, mỗi lời một đối chứng:
  1. ẢNH THẬT: `fixtures/mat_pd.jpg` ra đúng một mặt, hộp nằm trong ảnh, IPD dương.
  2. TOẠ ĐỘ LÀ THẬT, không phải «giữa khung» mặc định: cùng ảnh dán vào mép TRÁI một tấm rộng ⇒ tâm
     hộp x < 0,35; dán vào mép PHẢI ⇒ x > 0,65 (đối chứng dương của nhau). Tấm trơn ⇒ 0 mặt.
  3. VIDEO + NHẢY GIÂY: MP4 nửa đầu mặt bên trái, nửa sau mặt bên phải ⇒ `giay=0` ra trái, `giay=0,8`
     ra phải (đối chứng: bỏ nhảy giây thì hai lần đọc như nhau). Xin quá đuôi ⇒ lùi về khung đầu.
  4. ĐẦU VÀO SAI nói đúng loại lỗi: thiếu file ⇒ FileNotFoundError; rác mang đuôi .mp4 ⇒ RuntimeError.
  5. ROUTE `/mat-khung` thật: 200 + hình dạng, 400 thiếu path, 404 file vắng, `/health` khai `matKhung`.
  6. ẢNH NHÓM 6 MẶT (lưới FFHQ của HM-AI-24): ra ĐỦ 6 mặt — trần của auto crop, không phải trần 4 mặc định
     (đo 24/09: trần 4 bỏ đúng mặt IPD lớn nhất ⇒ Ken Burns có thể zoom cắt đầu người chính). Đối chứng
     dương ngay trong ca: `landmarks.detect` trần 4 trên cùng ảnh chỉ ra 4. Máy không có corpus ⇒ BỎ QUA.
  7. QUỸ ĐẠO (HM-AI-22, `quy_dao_mat` + route `/mat-quy-dao`): mẫu đều 5/s trên một đoạn, `t` từ đầu đoạn,
     toạ độ đổi đúng lúc mặt đổi bên (đối chứng của nhau); quá đuôi trả phần có; route 200/400/404 + cờ.
  8. ĐỊNH DANH BỘ DÒ QUỸ ĐẠO (R06/F4b, `dinh_danh_quy_dao`): tất định (hai lần trùng), đổi TỪNG vế (hằng lấy
     mẫu · byte model · phiên bản thuật toán · ngưỡng) ⇒ đổi `id`, trả vế về ⇒ `id` cũ (đối chứng dương của
     nhau); thiếu model ⇒ `None`; `/health.matQuyDaoDinhDanh` và `dinhDanh` của `/mat-quy-dao` = cùng `id`.

Chạy: engine/.venv/bin/python -m pytest tests/test_mat_khung.py
"""
from __future__ import annotations

import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from retouch import mat_khung  # noqa: E402

ANH = Path(__file__).parent / "fixtures" / "mat_pd.jpg"
#: Cùng lưới 3×2 ô 512 của `test_landmarks_khoa_so_mat.py` (HM-AI-24) — ảnh có sẵn, KHÔNG tải gì.
FFHQ = ROOT / "bench" / "corpus" / "images" / "ffhq"
ANH_GHEP = ("00000.png", "00293.png", "00586.png", "00879.png", "01172.png", "01464.png")


@pytest.fixture()
def td():
    with tempfile.TemporaryDirectory() as d:
        yield Path(d)


def _tam(mat: dict) -> tuple[float, float]:
    x0, y0, x1, y1 = mat["box"]
    return (x0 + x1) / 2, (y0 + y1) / 2


def _tam_rong(ben: str) -> np.ndarray:
    """Tấm 2400×1100 xám, dán `mat_pd.jpg` (713×1069) vào mép trái hoặc phải."""
    anh = cv2.imread(str(ANH))
    tam = np.full((1100, 2400, 3), 128, np.uint8)
    h, w = anh.shape[:2]
    x = 20 if ben == "trai" else 2400 - w - 20
    tam[15:15 + h, x:x + w] = anh
    return tam


def test_anh_that() -> None:
    kq = mat_khung.do_mat(ANH)
    assert (kq["width"], kq["height"]) == (713, 1069), kq
    assert len(kq["faces"]) == 1, kq
    x0, y0, x1, y1 = kq["faces"][0]["box"]
    assert 0 <= x0 < x1 <= 1 and 0 <= y0 < y1 <= 1, kq
    assert kq["faces"][0]["ipd"] > 0.05, kq


def test_toa_do_that(td: Path) -> None:
    trai, phai, tron = td / "trai.png", td / "phai.png", td / "tron.png"
    cv2.imwrite(str(trai), _tam_rong("trai"))
    cv2.imwrite(str(phai), _tam_rong("phai"))
    cv2.imwrite(str(tron), np.full((1100, 2400, 3), 128, np.uint8))
    kt, kp = mat_khung.do_mat(trai), mat_khung.do_mat(phai)
    assert len(kt["faces"]) == 1 and len(kp["faces"]) == 1, (kt, kp)
    assert _tam(kt["faces"][0])[0] < 0.35, kt
    assert _tam(kp["faces"][0])[0] > 0.65, kp
    assert mat_khung.do_mat(tron)["faces"] == []


def test_video_nhay_giay(td: Path) -> None:
    mp4 = td / "clip.mp4"
    vw = cv2.VideoWriter(str(mp4), cv2.VideoWriter_fourcc(*"mp4v"), 30, (1200, 550))
    assert vw.isOpened()
    for i in range(30):
        vw.write(cv2.resize(_tam_rong("trai" if i < 15 else "phai"), (1200, 550), interpolation=cv2.INTER_AREA))
    vw.release()
    dau = mat_khung.do_mat(mp4, 0.0)
    sau = mat_khung.do_mat(mp4, 0.8)
    assert (dau["width"], dau["height"]) == (1200, 550), dau
    assert len(dau["faces"]) == 1 and _tam(dau["faces"][0])[0] < 0.35, dau
    assert len(sau["faces"]) == 1 and _tam(sau["faces"][0])[0] > 0.65, sau
    qua = mat_khung.do_mat(mp4, 99.0)                 # quá đuôi ⇒ khung đầu, không lỗi
    assert len(qua["faces"]) == 1 and _tam(qua["faces"][0])[0] < 0.35, qua


def test_dau_vao_sai(td: Path) -> None:
    with pytest.raises(FileNotFoundError):
        mat_khung.do_mat(td / "vang.mp4")
    rac = td / "rac.mp4"
    rac.write_bytes(b"khong phai video")
    with pytest.raises(RuntimeError):
        mat_khung.do_mat(rac)


def test_route_http(td: Path) -> None:
    import json
    import threading
    import urllib.error
    import urllib.request
    from http.server import ThreadingHTTPServer

    sys.path.insert(0, str(ROOT / "server"))
    from server import service

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{httpd.server_address[1]}"

    def goi(body: dict) -> tuple[int, dict]:
        req = urllib.request.Request(f"{base}/mat-khung", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    try:
        ma, kq = goi({"path": str(ANH), "giay": 0})
        assert ma == 200 and len(kq["faces"]) == 1 and len(kq["faces"][0]["box"]) == 4, kq
        assert goi({})[0] == 400
        assert goi({"path": str(td / "vang.jpg")})[0] == 404
        with urllib.request.urlopen(f"{base}/health", timeout=30) as r:
            assert "matKhung" in json.loads(r.read())["features"]
    finally:
        httpd.shutdown()
        httpd.server_close()


def _clip_trai_phai(duong: Path, so_khung: int = 60, doi: int = 30) -> None:
    """MP4 30 khung/s 1200×550: `doi` khung đầu mặt bên TRÁI, phần sau mặt bên PHẢI."""
    vw = cv2.VideoWriter(str(duong), cv2.VideoWriter_fourcc(*"mp4v"), 30, (1200, 550))
    assert vw.isOpened()
    trai = cv2.resize(_tam_rong("trai"), (1200, 550), interpolation=cv2.INTER_AREA)
    phai = cv2.resize(_tam_rong("phai"), (1200, 550), interpolation=cv2.INTER_AREA)
    for i in range(so_khung):
        vw.write(trai if i < doi else phai)
    vw.release()


def test_quy_dao_mat(td: Path) -> None:
    """
    HM-AI-22 — mẫu ĐỀU 5/s trên một ĐOẠN, `t` tính từ đầu đoạn (đồng hồ của mắt `crop` sau
    `setpts=PTS-STARTPTS`), toạ độ thật theo thời gian. Đối chứng dương: nửa đầu trái / nửa sau phải —
    một bộ lấy mẫu trả cùng một khung (không tiến giờ) thì hai nửa như nhau.
    """
    mp4 = td / "clip.mp4"
    _clip_trai_phai(mp4)                                  # 2 s: mặt đổi bên ở giây 1,0
    kq = mat_khung.quy_dao_mat(mp4, 0.4, 1.8)
    assert (kq["width"], kq["height"]) == (1200, 550), kq
    t = [m["t"] for m in kq["mau"]]
    assert len(t) == 8, t                                 # 0 · 0,2 · … · 1,4 (đoạn 1,4 s)
    assert t[0] < 0.04 and all(abs((b - a) - 0.2) < 0.04 for a, b in zip(t, t[1:])), t
    for m in kq["mau"]:
        assert len(m["faces"]) == 1, m
        x = _tam(m["faces"][0])[0]
        # Giờ nguồn = 0,4 + t; mặt đổi bên ở 1,0 s nguồn ⇒ t < 0,6 bên trái, t ≥ 0,6 bên phải.
        assert (x < 0.35) if m["t"] < 0.58 else (x > 0.65), (m, t)
    assert kq["fps"] == 5.0


def test_quy_dao_mat_bien(td: Path) -> None:
    """Đoạn quá đuôi ⇒ trả phần có (không lỗi); đoạn bắt đầu sau đuôi ⇒ RuntimeError; thiếu file ⇒ FileNotFoundError."""
    mp4 = td / "clip.mp4"
    _clip_trai_phai(mp4)
    kq = mat_khung.quy_dao_mat(mp4, 1.2, 60.0)
    assert 3 <= len(kq["mau"]) <= 5, kq["mau"]
    with pytest.raises(RuntimeError):
        mat_khung.quy_dao_mat(mp4, 30.0, 31.0)
    with pytest.raises(FileNotFoundError):
        mat_khung.quy_dao_mat(td / "vang.mp4", 0, 1)


def test_route_quy_dao(td: Path) -> None:
    import json
    import threading
    import urllib.error
    import urllib.request
    from http.server import ThreadingHTTPServer

    sys.path.insert(0, str(ROOT / "server"))
    from server import service

    mp4 = td / "clip.mp4"
    _clip_trai_phai(mp4)
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{httpd.server_address[1]}"

    def goi(body: dict) -> tuple[int, dict]:
        req = urllib.request.Request(f"{base}/mat-quy-dao", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    try:
        ma, kq = goi({"path": str(mp4), "batDau": 0, "ketThuc": 1.0})
        assert ma == 200 and len(kq["mau"]) == 6 and kq["width"] == 1200, kq
        assert len(kq["mau"][0]["faces"]) == 1 and len(kq["mau"][0]["faces"][0]["box"]) == 4, kq
        assert goi({})[0] == 400
        assert goi({"path": str(mp4), "batDau": 1, "ketThuc": 1})[0] == 400
        assert goi({"path": str(mp4), "batDau": "x", "ketThuc": 1})[0] == 400
        assert goi({"path": str(td / "vang.mp4"), "batDau": 0, "ketThuc": 1})[0] == 404
        with urllib.request.urlopen(f"{base}/health", timeout=30) as r:
            h = json.loads(r.read())
        assert "matQuyDao" in h["features"]
        # R06/F4b: /health khai định danh bộ dò, và mẫu vừa trả mang ĐÚNG định danh ấy.
        dd = mat_khung.dinh_danh_quy_dao()
        assert dd is not None and h["matQuyDaoDinhDanh"] == dd["id"] == kq["dinhDanh"], (h.get("matQuyDaoDinhDanh"), kq.get("dinhDanh"))
    finally:
        httpd.shutdown()
        httpd.server_close()


def test_dinh_danh_quy_dao(td: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """
    R06/F4b — định danh tất định của bộ dò quỹ đạo. Mỗi vế một cặp: đổi ⇒ `id` khác; trả về ⇒ `id` gốc
    (đối chứng dương: một `id` hằng thì mọi cặp «khác» đều đỏ, một `id` ngẫu nhiên thì cặp «trả về» đỏ).
    """
    import shutil

    from retouch import landmarks

    goc = mat_khung.dinh_danh_quy_dao()
    assert goc is not None, "máy dev phải có model + mediapipe"
    assert goc == mat_khung.dinh_danh_quy_dao()
    assert len(goc["id"]) == 16 and all(c in "0123456789abcdef" for c in goc["id"]), goc["id"]
    assert goc["canhDo"] == mat_khung.CANH_DO_QUY_DAO and goc["fps"] == mat_khung.FPS_QUY_DAO

    def id_khi(ten: str, gia_tri, mod=mat_khung) -> str:
        with monkeypatch.context() as m:
            m.setattr(mod, ten, gia_tri)
            dd = mat_khung.dinh_danh_quy_dao()
            assert dd is not None
            return dd["id"]

    for ten, gia_tri in (("CANH_DO_QUY_DAO", 640), ("FPS_QUY_DAO", 10.0), ("TRAN_MAU", 900), ("THUAT_TOAN_QUY_DAO", 2)):
        assert id_khi(ten, gia_tri) != goc["id"], ten
    assert id_khi("NGUONG_DO_MAT", 0.5, landmarks) != goc["id"]
    assert mat_khung.dinh_danh_quy_dao()["id"] == goc["id"]          # trả vế về ⇒ id gốc

    # Byte model đổi (bản sao lệch MỘT byte) ⇒ id khác; bản sao y hệt ⇒ id gốc (không băm đường dẫn).
    y_het = td / "y_het.task"
    shutil.copyfile(landmarks.MODEL, y_het)
    assert id_khi("MODEL", y_het, landmarks) == goc["id"]
    lech = td / "lech.task"
    b = bytearray(landmarks.MODEL.read_bytes())
    b[-1] ^= 0xFF
    lech.write_bytes(bytes(b))
    assert id_khi("MODEL", lech, landmarks) != goc["id"]

    with monkeypatch.context() as m:
        m.setattr(landmarks, "MODEL", td / "vang.task")
        assert mat_khung.dinh_danh_quy_dao() is None


@pytest.mark.skipif(not all((FFHQ / t).exists() for t in ANH_GHEP),
                    reason="thiếu corpus FFHQ (bench/corpus/images/ffhq) — không tải ảnh mới")
def test_anh_nhom_sau_mat(td: Path) -> None:
    from retouch import autocrop, landmarks

    o = [cv2.resize(cv2.imread(str(FFHQ / t)), (512, 512), interpolation=cv2.INTER_AREA) for t in ANH_GHEP]
    luoi = np.vstack([np.hstack(o[:3]), np.hstack(o[3:])])
    duong = td / "nhom.png"
    cv2.imwrite(str(duong), luoi)
    kq = mat_khung.do_mat(duong)
    assert len(kq["faces"]) == autocrop.SO_MAT_TOI_DA == 6, kq
    # Sắp theo IPD giảm dần (mặt lớn trước) — thứ tự `vungGiu` phía app không phụ thuộc, nhưng hợp đồng nói vậy.
    ipd = [m["ipd"] for m in kq["faces"]]
    assert ipd == sorted(ipd, reverse=True), ipd
    # Đối chứng dương: trần 4 trên CHÍNH ảnh này bỏ mặt — ca trên mới có nghĩa.
    assert len(landmarks.detect(luoi, max_faces=4)) == 4


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-q"]))
