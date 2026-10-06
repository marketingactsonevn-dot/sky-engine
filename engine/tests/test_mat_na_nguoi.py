"""
MẶT NẠ NGƯỜI THEO VIDEO (HM-AI-27) — phần engine của gate `check:cut:matnanguoi`.

  1. LƯỚI GIỜ: mẫu k lấy khung GẦN NHẤT với `batDau + k/10` (video 25 khung/s, mỗi khung mang số thứ tự
     trong độ sáng) · nguồn thưa hơn 10/s ⇒ một khung phủ nhiều mốc, số mẫu vẫn khớp lưới.
  2. LÀM MƯỢT «tv3»: trung vị 3 khung CĂN GIỮA — gai một khung bị xoá, không trễ, đủ số mẫu, biên lặp.
  3. BỘ NHỚ ĐỆM: lần hai trả `reused` không tính lại · manifest mất (lượt dở) ⇒ xoá khung cũ, tính lại ·
     sửa file nguồn (mtime) ⇒ khoá khác.
  4. HUỶ giữa chừng ⇒ `InterruptedError`, không manifest · thiếu model ⇒ `RuntimeError`, không ghi gì.
  5. MODEL THẬT + ĐỐI CHỨNG DƯƠNG (cần sidecar ffmpeg + corpus FFHQ, không tải gì): cảnh TĨNH có nhiễu hạt
     theo thời gian — bỏ làm mượt («khong») thì độ nhấp nháy PHẢI cao hơn «tv3» rõ rệt; mặt nạ khớp mốc
     BiRefNet (IoU ≥ 0,85) trên chính khung ấy.
  6. HÀNG RIÊNG `MATNA_JOBS` (không phải `JOBS` xuất): nhường lô xuất đang chạy · tiến độ theo mẫu · lỗi ra
     MỘT câu (không tên lớp ngoại lệ) · huỷ.
  7. ROUTE THẬT `POST /mat-na-nguoi` · `GET /mat-na-nguoi/{id}` · `DELETE` · cờ `/health` `matNaNguoi`.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

import cv2
import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))
sys.path.insert(0, str(ENGINE / "server"))

from retouch import mat_na_nguoi as mnn, segment  # noqa: E402

FF = ENGINE.parent / "app" / "src-tauri" / "binaries" / "ffmpeg-aarch64-apple-darwin"
FFHQ = ENGINE / "bench" / "corpus" / "images" / "ffhq" / "00000.png"
_can_ff = pytest.mark.skipif(not FF.exists(), reason="thiếu sidecar ffmpeg")


def _video_so(tmp: Path, fps: int, giay: float, ten: str = "so.mp4") -> Path:
    """Video xám đồng màu, khung i sáng `10 + 4·i` — đọc lại độ sáng là biết khung nào đã được lấy."""
    out = tmp / ten
    n = int(round(fps * giay))
    expr = f"10+4*N"
    subprocess.run([str(FF), "-y", "-v", "error", "-f", "lavfi", "-i", f"color=c=black:s=64x48:r={fps}:d={giay}",
                    "-vf", f"format=gray,geq=lum='{expr}',format=yuv420p", "-frames:v", str(n),
                    "-c:v", "libx264", "-qp", "0", "-preset", "ultrafast", str(out)], check=True)
    return out


def _gia_nguoi(monkeypatch: pytest.MonkeyPatch, dem: list[int] | None = None) -> None:
    """`xac_suat_nguoi` giả: alpha = độ sáng trung bình của khung (0..1) — chuỗi PNG ghi lại khung đã dùng."""
    def gia(bgr: np.ndarray) -> np.ndarray:
        if dem is not None:
            dem.append(1)
        return np.full((12, 16), float(bgr.mean()) / 255.0, dtype=np.float32)
    monkeypatch.setattr(mnn, "xac_suat_nguoi", gia)
    monkeypatch.setattr(segment, "is_available", lambda: True)


def _doc(man: dict) -> list[float]:
    d = Path(man["dir"])
    return [float(cv2.imread(str(d / mnn.TEN_KHUNG.format(k)), cv2.IMREAD_GRAYSCALE).mean())
            for k in range(man["n"])]


# ── 1 · lưới giờ ──────────────────────────────────────────────────────────────────────────────

@_can_ff
def test_luoi_gio_chon_khung_gan_nhat(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _gia_nguoi(monkeypatch)
    v = _video_so(tmp_path, 25, 3.0)
    bd, kt = 0.33, 2.2
    man = mnn.tao_chuoi(v, bd, kt, tmp_path / "ra", lam_muot="khong")
    assert man["n"] == int(np.floor((kt - bd) * 10 + 1e-6)) + 1 == 19
    sang = _doc(man)
    for k, s in enumerate(sang):
        t = bd + k / 10
        i = int(np.floor(t * 25 + 0.5))                     # khung gần nhất (hoà ⇒ khung sau, 1/50 s)
        assert abs(s - (10 + 4 * i)) <= 2.5, (k, t, s, 10 + 4 * i)
    assert man["srcWidth"] == 64 and man["srcHeight"] == 48 and man["fps"] == 10.0

    # Nguồn 4 khung/s (thưa hơn 10/s): mỗi khung phủ 2–3 mốc, số mẫu vẫn đúng lưới, không mốc nào bị nhảy.
    v4 = _video_so(tmp_path, 4, 2.0, "thua.mp4")
    m4 = mnn.tao_chuoi(v4, 0.0, 1.5, tmp_path / "ra", lam_muot="khong")
    s4 = _doc(m4)
    assert m4["n"] == 16 and len(s4) == 16
    for k, s in enumerate(s4):
        i = int(np.floor((k / 10) * 4 + 0.5))
        assert abs(s - (10 + 4 * i)) <= 2.5, (k, s, i)


# ── 2 · làm mượt ──────────────────────────────────────────────────────────────────────────────

def test_tv3_trung_vi_can_giua() -> None:
    vao = [np.full((2, 2), v, np.float32) for v in (0, 1, 0, 0, 1, 1)]
    lm = mnn._LamMuot("tv3")
    ra = [float(a[0, 0]) for x in vao for a in lm.day(x)] + [float(a[0, 0]) for a in lm.het()]
    assert ra == [0, 0, 0, 0, 1, 1], ra                     # gai ở mẫu 1 biến mất, bước ở mẫu 4 KHÔNG trễ
    ema = mnn._LamMuot("ema")
    re = [float(a[0, 0]) for x in vao for a in ema.day(x)] + [float(a[0, 0]) for a in ema.het()]
    assert len(re) == 6 and re[4] == 0.5625                 # EMA: bước bị TRỄ (đối chứng: vì sao không chọn)
    assert [float(a[0, 0]) for x in vao for a in mnn._LamMuot("khong").day(x)] == [0, 1, 0, 0, 1, 1]


# ── 3 · bộ nhớ đệm ────────────────────────────────────────────────────────────────────────────

@_can_ff
def test_bo_nho_dem(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    dem: list[int] = []
    _gia_nguoi(monkeypatch, dem)
    v = _video_so(tmp_path, 25, 1.2)
    goc = tmp_path / "ra"
    m1 = mnn.tao_chuoi(v, 0.0, 1.0, goc)
    lan1 = len(dem)
    assert m1["reused"] is False and lan1 > 0 and (Path(m1["dir"]) / mnn.TEN_MANIFEST).is_file()
    m2 = mnn.tao_chuoi(v, 0.0, 1.0, goc)
    assert m2["reused"] is True and len(dem) == lan1 and m2["key"] == m1["key"]
    # Lượt dở: mất manifest + một khung rác thừa ⇒ tính lại TỪ ĐẦU, rác bị dọn.
    (Path(m1["dir"]) / mnn.TEN_MANIFEST).unlink()
    (Path(m1["dir"]) / mnn.TEN_KHUNG.format(999)).write_bytes(b"rac")
    m3 = mnn.tao_chuoi(v, 0.0, 1.0, goc)
    assert m3["reused"] is False and len(dem) > lan1
    assert not (Path(m3["dir"]) / mnn.TEN_KHUNG.format(999)).exists()
    # Đổi nguồn (mtime) ⇒ khoá khác; đổi đoạn ⇒ khoá khác.
    os.utime(v, (time.time() + 5, time.time() + 5))
    assert mnn.khoa(v, 0.0, 1.0) != m1["key"]
    assert mnn.khoa(v, 0.0, 0.9) != mnn.khoa(v, 0.0, 1.0)
    with pytest.raises(ValueError):
        mnn.tao_chuoi(v, 1.0, 1.0, goc)
    with pytest.raises(FileNotFoundError):
        mnn.tao_chuoi(tmp_path / "vang.mp4", 0.0, 1.0, goc)


# ── 4 · huỷ + thiếu model ─────────────────────────────────────────────────────────────────────

@_can_ff
def test_huy_va_thieu_model(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _gia_nguoi(monkeypatch)
    v = _video_so(tmp_path, 25, 1.2)
    xong: list[int] = []
    with pytest.raises(InterruptedError):
        mnn.tao_chuoi(v, 0.0, 1.0, tmp_path / "ra", tien_do=lambda a, b: xong.append(a), huy=lambda: len(xong) >= 3)
    thu_muc = tmp_path / "ra" / mnn.khoa(v, 0.0, 1.0)
    assert not (thu_muc / mnn.TEN_MANIFEST).exists() and mnn.doc_manifest(thu_muc) is None
    monkeypatch.setattr(segment, "is_available", lambda: False)
    with pytest.raises(RuntimeError, match="Thiếu model"):
        mnn.tao_chuoi(v, 0.0, 0.8, tmp_path / "ra2")
    assert not (tmp_path / "ra2").exists() or not any((tmp_path / "ra2").iterdir())


# ── 5 · model thật + đối chứng dương ──────────────────────────────────────────────────────────

@_can_ff
@pytest.mark.skipif(not FFHQ.exists() or not segment.is_available(), reason="thiếu corpus FFHQ hay model selfie")
def test_model_that_nhap_nhay_va_doi_chung(tmp_path: Path) -> None:
    from retouch import subject

    v = tmp_path / "tinh.mp4"
    subprocess.run([str(FF), "-y", "-v", "error", "-loop", "1", "-framerate", "24", "-i", str(FFHQ), "-t", "2.2",
                    "-vf", "scale=512:512,noise=alls=12:allf=t,format=yuv420p", "-c:v", "libx264", "-crf", "20",
                    str(v)], check=True)

    def nhap_nhay(man: dict) -> float:
        d = Path(man["dir"])
        ds = [cv2.imread(str(d / mnn.TEN_KHUNG.format(k)), cv2.IMREAD_GRAYSCALE).astype(np.float32) / 255
              for k in range(man["n"])]
        return float(np.mean([np.abs(ds[i] - ds[i - 1]).mean() for i in range(1, len(ds))]))

    khong = mnn.tao_chuoi(v, 0.0, 2.0, tmp_path / "ra", lam_muot="khong")
    tv3 = mnn.tao_chuoi(v, 0.0, 2.0, tmp_path / "ra", lam_muot="tv3")
    f0, f3 = nhap_nhay(khong), nhap_nhay(tv3)
    assert f0 > 0 and f3 < 0.7 * f0, (f0, f3)               # bỏ làm mượt ⇒ nhấp nháy TĂNG (đối chứng dương)

    anh = cv2.imread(str(FFHQ))
    a = mnn.xac_suat_nguoi(cv2.resize(anh, (512, 512)))
    b = subject.detect(anh)
    assert a is not None and b is not None
    b = cv2.resize(b, (a.shape[1], a.shape[0]), interpolation=cv2.INTER_AREA)
    x, y = a >= 0.5, b >= 0.5
    iou = float((x & y).sum() / max(1, (x | y).sum()))
    assert iou >= 0.85 and x.mean() > 0.2, (iou, float(x.mean()))


# ── 6 · hàng riêng ────────────────────────────────────────────────────────────────────────────

@_can_ff
def test_hang_rieng_nhuong_xuat(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from server import service

    _gia_nguoi(monkeypatch)
    monkeypatch.setattr(service, "_NHUONG_XUAT_S", 0.02)
    monkeypatch.setattr(service, "_config_root", lambda: tmp_path / "cfg")
    assert service.MATNA_JOBS is not service.JOBS and service.MATNA_JOBS is not service.CULL_JOBS
    v = _video_so(tmp_path, 25, 1.2)

    xuat = service.Job(id="xuat-gia", photos=[], settings={}, state="running")
    service.JOBS._jobs[xuat.id] = xuat
    job = service.Job(id="nguoi-thu", photos=[{"path": str(v), "batDau": 0.0, "ketThuc": 1.0}], settings={})
    th = threading.Thread(target=service._tach_nguoi, args=(job,), daemon=True)
    try:
        th.start()
        time.sleep(0.2)
        assert job.done == 0, "lượt tách không nhường lô xuất đang chạy"
    finally:
        service.JOBS._jobs.pop(xuat.id, None)
    th.join(10)
    assert not th.is_alive() and job.state == "done" and job.done == job.total == 11
    man = job.outputs[0]
    assert man["n"] == 11 and Path(man["dir"]).parent == tmp_path / "cfg" / "mat-na-nguoi"
    khung = []
    while not job.events.empty():
        khung.append(job.events.get_nowait())
    assert [k["done"] for k in khung if k["type"] == "progress"] == list(range(1, 12))

    hong = service.Job(id="nguoi-hong", photos=[{"path": str(tmp_path / "vang.mp4"), "batDau": 0, "ketThuc": 1}],
                       settings={})
    service._tach_nguoi(hong)
    assert hong.state == "failed" and hong.error and "Error" not in hong.error and "vang.mp4" in hong.error

    huy = service.Job(id="nguoi-huy", photos=[{"path": str(v), "batDau": 0.0, "ketThuc": 0.9}], settings={})
    huy.cancel.set()
    service._tach_nguoi(huy)
    assert huy.state == "cancelled" and huy.done == 0


# ── 7 · route thật ────────────────────────────────────────────────────────────────────────────

@_can_ff
def test_route_http(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import urllib.error
    import urllib.request
    from http.server import ThreadingHTTPServer

    from server import service

    _gia_nguoi(monkeypatch)
    monkeypatch.setattr(service, "_config_root", lambda: tmp_path / "cfg")
    v = _video_so(tmp_path, 25, 1.2)
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{httpd.server_address[1]}"

    def goi(method: str, duong: str, body: dict | None = None) -> tuple[int, dict]:
        req = urllib.request.Request(f"{base}{duong}", method=method,
                                     data=None if body is None else json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    try:
        ma, kq = goi("POST", "/mat-na-nguoi", {"path": str(v), "batDau": 0.1, "ketThuc": 0.9})
        assert ma == 202, kq
        jid = kq["id"]
        for _ in range(400):
            ma, kq = goi("GET", f"/mat-na-nguoi/{jid}")
            if kq["state"] in ("done", "failed"):
                break
            time.sleep(0.05)
        assert ma == 200 and kq["state"] == "done", kq
        man = kq["outputs"][0]
        assert man["n"] == 9 and man["batDau"] == 0.1 and Path(man["dir"], mnn.TEN_KHUNG.format(8)).is_file()
        assert all(j["id"] != jid for j in service.JOBS.all()), "lượt tách lọt vào hàng XUẤT"
        assert goi("POST", "/mat-na-nguoi", {"batDau": 0, "ketThuc": 1})[0] == 400
        assert goi("POST", "/mat-na-nguoi", {"path": str(tmp_path / "vang.mp4"), "ketThuc": 1})[0] == 404
        assert goi("POST", "/mat-na-nguoi", {"path": str(v), "batDau": 1, "ketThuc": 1})[0] == 400
        assert goi("POST", "/mat-na-nguoi", {"path": str(v), "batDau": 0, "ketThuc": 9999})[0] == 400
        assert goi("GET", "/mat-na-nguoi/khong-co")[0] == 404
        assert goi("DELETE", f"/mat-na-nguoi/{jid}") == (200, {"cancelled": False})
        assert "matNaNguoi" in goi("GET", "/health")[1]["features"]
    finally:
        httpd.shutdown()
        httpd.server_close()


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-q"]))
