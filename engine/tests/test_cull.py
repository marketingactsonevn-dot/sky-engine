"""
GỢI Ý LỌC ẢNH (HM-AI-04 · HM-AI-28 · HM-RT-17) — gate `check:cull`.

  1. Công thức vùng nét hai thang (`sharpness.mat_na_vung_net`) TRÙNG bản vòng lặp thô viết lại từ
     điều kiện của RawTherapee (σ₃ ≤ 80 · σ₃ > σ₉ · σ₉ > 8, độ sáng Rec.601) trên phần lõi ảnh.
  2. Đối chứng dương «mờ»: tỉ lệ vùng nét của một ảnh vân GIẢM NGHIÊM theo σ Gauss 0 → 1,5 → 3;
     vùng phẳng và cạnh gắt (σ₃ > 80) không bao giờ là «nét».
  3. Mắt nhắm (ảnh thật FFHQ 26359 nhắm mắt · 00000 mở mắt) — và ĐỎ KHI TẮT BLENDSHAPES: cùng ảnh,
     bộ dò không xin hệ số ⇒ cờ biến mất (chứng minh cờ đọc đúng blendshapes, không đoán từ mốc).
  4. Mờ nét: 00000 gốc không cờ; cùng ảnh mờ Gauss σ 3 px ⇒ «mo-net».
  5. Đối chứng âm: chấm xong, file 0 byte đổi, mảng vào 0 bit đổi (bất biến 1 — chỉ gợi ý).
  6. Cache theo (đường, mtime, cỡ): lần hai không chấm lại; sửa mtime ⇒ chấm lại.
  7. Hàng job RIÊNG `CULL_JOBS` (không phải `JOBS` xuất): nhường khi có job xuất đang chạy · một
     ảnh hỏng vào `skipped`, lô đi tiếp · khung `progress` mang `goiY` · huỷ được.
  8. Route thật `POST /cull` · `GET /cull/{id}` · `DELETE /cull/{id}` · cờ `/health` `goiYLoc`.

Ca 3–5 cần corpus FFHQ (`bench/corpus/images/ffhq`, có sẵn, KHÔNG tải gì); máy không có ⇒ BỎ QUA
(lệ `check:bodomat`).
"""
from __future__ import annotations

import hashlib
import json
import os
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

from retouch import culling, landmarks, sharpness  # noqa: E402

FFHQ = ENGINE / "bench" / "corpus" / "images" / "ffhq"
NHAM, MO = "26359.png", "00000.png"
_can_ffhq = pytest.mark.skipif(not all((FFHQ / t).exists() for t in (NHAM, MO)),
                               reason="thiếu corpus FFHQ (bench/corpus/images/ffhq) — không tải ảnh mới")


def _anh_van(seed: int = 7, n: int = 160) -> np.ndarray:
    """Ảnh vân tổng hợp: chấm nhỏ tương phản vừa trên nền xám — có chi tiết ở thang 3 px."""
    rng = np.random.default_rng(seed)
    L = np.full((n, n), 120.0)
    for _ in range(n * 6):
        y, x = rng.integers(2, n - 2, 2)
        L[y - 1:y + 1, x - 1:x + 1] += rng.uniform(-45, 45)
    L = np.clip(L, 0, 255).astype(np.uint8)
    return cv2.merge([L, L, L])


def _tham_chieu(bgr: np.ndarray) -> np.ndarray:
    """Vòng lặp thô: điều kiện nguồn trên cửa 3×3 / 9×9 CÙNG TÂM, float64. Chỉ phần lõi (mép 4 px)."""
    b, g, r = [c.astype(np.float64) for c in cv2.split(bgr)]
    L = 0.299 * r + 0.587 * g + 0.114 * b
    h, w = L.shape
    out = np.zeros((h, w), bool)
    for i in range(4, h - 4):
        for j in range(4, w - 4):
            s3 = L[i - 1:i + 2, j - 1:j + 2].std()
            s9 = L[i - 4:i + 5, j - 4:j + 5].std()
            out[i, j] = (80.0 >= s3) and (s3 > s9) and (s9 > 8.0)
    return out


# ── 1 · công thức ─────────────────────────────────────────────────────────────────────────────

def test_cong_thuc_trung_vong_lap_tho() -> None:
    img = _anh_van(n=72)
    ta = sharpness.mat_na_vung_net(img)[4:-4, 4:-4]
    tc = _tham_chieu(img)[4:-4, 4:-4]
    lech = float((ta != tc).mean())
    assert tc.any(), "ảnh vân phải có pixel nét theo tham chiếu (phép đo có nghĩa)"
    assert lech <= 0.001, f"lệch tham chiếu {lech:.4%} (chỉ được lệch do làm tròn float32 ở sát ngưỡng)"


# ── 2 · đối chứng dương «mờ» ─────────────────────────────────────────────────────────────────

def test_mo_gauss_lam_tut_ti_le() -> None:
    img = _anh_van()
    r0 = sharpness.ti_le_vung_net(img)
    r07 = sharpness.ti_le_vung_net(cv2.GaussianBlur(img, (0, 0), 0.7))
    r15 = sharpness.ti_le_vung_net(cv2.GaussianBlur(img, (0, 0), 1.5))
    r3 = sharpness.ti_le_vung_net(cv2.GaussianBlur(img, (0, 0), 3.0))
    assert r0 > 0.05 and r0 > r07 >= r15 >= r3, (r0, r07, r15, r3)
    assert r15 < 0.5 * r0, f"σ 1,5 phải tụt rõ (ít nhất nửa): {r0:.4f} → {r15:.4f}"
    phang = np.full((64, 64, 3), 128, np.uint8)
    assert sharpness.ti_le_vung_net(phang) == 0.0
    canh = np.zeros((64, 64, 3), np.uint8)
    canh[:, 32:] = 255                                     # cạnh gắt: σ₃ ≈ 120 > 80
    assert sharpness.mat_na_vung_net(canh)[:, 28:36].sum() == 0
    # Mặt nạ con: tỉ lệ chỉ tính trong vùng được chỉ
    m = np.zeros(img.shape[:2], bool)
    m[:, :80] = True
    assert abs(sharpness.ti_le_vung_net(img, m)
               - float(sharpness.mat_na_vung_net(img)[:, :80].mean())) < 1e-9


# ── 3 · mắt nhắm + đỏ khi tắt blendshapes ─────────────────────────────────────────────────────

@_can_ffhq
def test_mat_nham_va_do_khi_tat_blendshapes(monkeypatch: pytest.MonkeyPatch) -> None:
    nham = cv2.imread(str(FFHQ / NHAM))
    mo = cv2.imread(str(FFHQ / MO))
    kq_nham = culling.cham(nham)
    kq_mo = culling.cham(mo)
    assert "mat-nham" in kq_nham["co"], kq_nham
    assert kq_nham["diem"]["nham"] >= culling.NGUONG_NHAM
    assert "mat-nham" not in kq_mo["co"], kq_mo
    # Tắt blendshapes (bộ dò không xin hệ số) ⇒ cờ phải MẤT — nó đọc blendshapes thật.
    goc = landmarks._get_detector
    monkeypatch.setattr(landmarks, "_get_detector", lambda k=4, blendshapes=False: goc(k, False))
    tat = culling.cham(nham)
    assert "mat-nham" not in tat["co"] and "nham" not in tat["diem"], tat


# ── 4 · mờ nét ────────────────────────────────────────────────────────────────────────────────

@_can_ffhq
def test_mo_net_doi_chung() -> None:
    mo = cv2.imread(str(FFHQ / MO))
    goc = culling.cham(mo)
    assert "mo-net" not in goc["co"] and "mat-mo" not in goc["co"], goc
    mo3 = culling.cham(cv2.GaussianBlur(mo, (0, 0), 3.0))
    assert "mo-net" in mo3["co"], mo3
    assert mo3["diem"]["lap"] < goc["diem"]["lap"] and mo3["diem"]["vungNet"] < goc["diem"]["vungNet"]
    json.dumps(goc, allow_nan=False)                       # tuần tự hoá được (khung SSE)


# ── 5 · chỉ đọc ───────────────────────────────────────────────────────────────────────────────

@_can_ffhq
def test_chi_doc_khong_doi_bit(tmp_path: Path) -> None:
    p = tmp_path / "a.png"
    p.write_bytes((FFHQ / NHAM).read_bytes())
    truoc = hashlib.sha256(p.read_bytes()).hexdigest()
    mt = p.stat().st_mtime_ns
    culling.cham_file(str(p))
    assert hashlib.sha256(p.read_bytes()).hexdigest() == truoc and p.stat().st_mtime_ns == mt
    img = cv2.imread(str(p))
    ban = img.copy()
    culling.cham(img)
    assert np.array_equal(img, ban), "cham() đổi mảng vào"


# ── 6 · cache ─────────────────────────────────────────────────────────────────────────────────

def test_cache_theo_mtime(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    p = tmp_path / "b.png"
    cv2.imwrite(str(p), _anh_van())
    dem = []
    monkeypatch.setattr(culling, "cham", lambda img: dem.append(1) or {"v": 1, "mat": 0, "co": [], "diem": {}})
    culling._cache.clear()
    a = culling.cham_file(str(p))
    b = culling.cham_file(str(p))
    assert a is b and len(dem) == 1
    st = p.stat()
    os.utime(p, ns=(st.st_atime_ns, st.st_mtime_ns + 1_000_000_000))
    culling.cham_file(str(p))
    assert len(dem) == 2, "sửa mtime mà không chấm lại"
    with pytest.raises(FileNotFoundError):
        culling.cham_file(str(tmp_path / "vang.png"))


# ── 7 · hàng job riêng ────────────────────────────────────────────────────────────────────────

def test_hang_rieng_nhuong_xuat_bo_qua_anh_hong(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from server import service

    assert service.CULL_JOBS is not service.JOBS
    good = tmp_path / "c.png"
    cv2.imwrite(str(good), _anh_van())
    monkeypatch.setattr(culling, "cham", lambda img: {"v": 1, "mat": 0, "co": ["toi"], "diem": {}})
    monkeypatch.setattr(service, "_NHUONG_XUAT_S", 0.02)
    culling._cache.clear()

    xuat = service.Job(id="xuat-gia", photos=[], settings={}, state="running")
    service.JOBS._jobs[xuat.id] = xuat                      # một lô xuất «đang chạy»
    job = service.Job(id="cham-thu", photos=[{"path": str(good)}, {"path": str(tmp_path / "vang.png")}],
                      settings={})
    job.total = 2
    th = threading.Thread(target=service._cham_lo, args=(job,), daemon=True)
    try:
        th.start()
        time.sleep(0.2)
        assert job.done == 0, "lô chấm không nhường lô xuất đang chạy"
    finally:
        service.JOBS._jobs.pop(xuat.id, None)
    th.join(5)
    assert not th.is_alive() and job.state == "done" and job.done == 2
    assert [o["path"] for o in job.outputs] == [str(good)] and job.outputs[0]["goiY"]["co"] == ["toi"]
    assert len(job.skipped) == 1 and job.skipped[0]["path"].endswith("vang.png")
    khung = []
    while not job.events.empty():
        khung.append(job.events.get_nowait())
    assert [k.get("goiY", {}).get("co") for k in khung if k["type"] == "progress"] == [["toi"], None]

    huy = service.Job(id="cham-huy", photos=[{"path": str(good)}], settings={})
    huy.cancel.set()
    service._cham_lo(huy)
    assert huy.state == "cancelled" and huy.done == 0


# ── 8 · route thật ────────────────────────────────────────────────────────────────────────────

def test_route_http(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import urllib.error
    import urllib.request
    from http.server import ThreadingHTTPServer

    from server import service

    monkeypatch.setattr(culling, "cham", lambda img: {"v": 1, "mat": 1, "co": [], "diem": {"lSang": 60.0}})
    culling._cache.clear()
    anh = tmp_path / "d.png"
    cv2.imwrite(str(anh), _anh_van())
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
        ma, kq = goi("POST", "/cull", {"paths": [str(anh), str(anh)]})
        assert ma == 202 and kq["total"] in (0, 1), kq            # trùng đường ⇒ một ảnh
        jid = kq["id"]
        for _ in range(200):
            ma, kq = goi("GET", f"/cull/{jid}")
            if kq["state"] == "done":
                break
            time.sleep(0.05)
        assert ma == 200 and kq["state"] == "done" and kq["total"] == 1, kq
        assert kq["outputs"] == [{"path": str(anh), "goiY": {"v": 1, "mat": 1, "co": [], "diem": {"lSang": 60.0}}}]
        assert all(j["id"] != jid for j in service.JOBS.all()), "lô chấm lọt vào hàng XUẤT"
        assert goi("POST", "/cull", {"paths": []})[0] == 400
        assert goi("POST", "/cull", {"paths": [3]})[0] == 400
        assert goi("GET", "/cull/khong-co")[0] == 404
        assert goi("DELETE", f"/cull/{jid}") == (200, {"cancelled": False})   # đã xong ⇒ không huỷ
        assert "goiYLoc" in goi("GET", "/health")[1]["features"]
    finally:
        httpd.shutdown()
        httpd.server_close()


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-q"]))
