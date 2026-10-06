# -*- coding: utf-8 -*-
"""
GATE ASTRA-AUD-009 — LIFECYCLE OF A FINISHED RETOUCH JOB.

WHY: `Jobs` is built with `keep=0`, so `_trim` is a no-op, and nothing removed the payload of a
finished batch. The assumption behind that — "after a batch the user closes the app" — is
guaranteed by nothing in the UI; one wedding is dozens of exports in one session. Measured with
the real `Jobs` class (30 batches × 200 photos × 5 channels, no SSE subscriber):

    before: registry 21.5 MB · RSS +31.2 MB · 6 060 SSE frames waiting · growth is LINEAR
    after:  registry 15.0 MB · RSS +23.3 MB  (`photos`/`settings` released)
    after, with the age limit forced small to see 30 minutes of behaviour in 30 seconds:
            job registry FLAT at 7 jobs / 3.0 MB from batch 9 on, and back to 0 after idling

This file guards BEHAVIOUR, not RAM numbers: release exactly what nobody can read any more, do
NOT release what the app still asks for, and never touch a running job.

CAN FAIL: drop `job.buong_dau_vao()` in `Jobs._run` ⇒ VD-1 red; make `_don_rac` `return`
immediately ⇒ VD-3/VD-4/VD-6 red; let `_don_rac` drop jobs by `state` instead of
`ket_thuc_luc` ⇒ VD-5 red.

Chạy:  engine/.venv/bin/python -m pytest engine/tests/test_job_vong_doi.py -q   (~2 s)
"""
from __future__ import annotations

import sys
import threading
import time
from pathlib import Path

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))
sys.path.insert(0, str(ENGINE / "server"))

from server.service import Job, Jobs  # noqa: E402


def _lo(jid: str, n: int = 3) -> Job:
    """Một lô như `_jobs_post` dựng nó: ảnh có params, settings có thư mục xuất."""
    return Job(
        id=jid,
        photos=[{"path": f"/tmp/{jid}-{i}.CR3", "outName": f"IMG_{i}",
                 "params": {"exposure": 0.1, "skinSmooth": 30}} for i in range(n)],
        settings={"outputDir": "/tmp/xuat", "quality": 95, "kenh": [{"id": "web"}]},
    )


def _runner(job: Job) -> None:
    """Thân job giả — để lại đúng dấu vết mà `_render_batch` để lại: outputs + khung tiến độ."""
    for i in range(job.total):
        job.outputs.append({"output": f"/tmp/xuat/IMG_{i}.jpg", "bytes": 8_400_000})
        job.done += 1
        job.emit("progress", index=i, phase="done", done=job.done, total=job.total)
    job.state = "done"


def _hang_doi(**kw) -> Jobs:
    return Jobs(_runner, workers=1, name="test-vong-doi", **kw)


def _cho_xong(job: Job, han: float = 10.0) -> None:
    moc = time.time()
    while job.ket_thuc_luc is None and time.time() - moc < han:
        time.sleep(0.005)
    assert job.ket_thuc_luc is not None, "worker không đóng sổ job trong hạn"


# ══════════════════════════════════════════════════════════════════════════════════════════
# VD-1/VD-2 — BUÔNG ĐẦU VÀO, GIỮ NGUYÊN THỨ APP ĐỌC
# ══════════════════════════════════════════════════════════════════════════════════════════
def test_vd1_buong_photos_va_settings_khi_ket_thuc() -> None:
    jobs = _hang_doi(giu_giay=Jobs.GIU_JOB_S)
    job = _lo("vd1", n=4)
    jobs.add(job)
    _cho_xong(job)
    assert job.photos == [], "photos phải được buông — không route nào trả nó về app"
    assert job.settings == {}, "settings phải được buông"


def test_vd2_public_van_du_sau_khi_buong() -> None:
    """Cửa sổ đọc THẬT của app (`syncJob(id, true)` ngay lúc job dừng) không được hụt một chữ."""
    jobs = _hang_doi(giu_giay=Jobs.GIU_JOB_S)
    job = _lo("vd2", n=5)
    jobs.add(job)
    _cho_xong(job)
    p = jobs.get("vd2").public(full=True)
    assert p["state"] == "done"
    assert p["total"] == 5, "độ dài lô phải sống sót việc buông `photos`"
    assert p["done"] == 5
    assert p["outputCount"] == 5
    assert len(p["outputs"]) == 5, "danh sách file là thứ app ĐỌC — không được đụng"
    assert p["skipped"] == []
    assert jobs.all()[0]["id"] == "vd2", "GET /jobs vẫn dựng được bảng"


# ══════════════════════════════════════════════════════════════════════════════════════════
# VD-3/VD-4 — HAI MỐC TUỔI
# ══════════════════════════════════════════════════════════════════════════════════════════
def test_vd3_khung_sse_chi_bi_vet_sau_cua_so_an_toan(monkeypatch) -> None:
    """
    Trước `GIU_KHUNG_S`: khung còn nguyên (một luồng SSE đang đọc dở phải nhận khung `done`
    THẬT của nó). Sau đó: vét — lưới đỡ (2) của `_events` tự dựng khung done từ `job.state`.
    """
    jobs = _hang_doi(giu_giay=Jobs.GIU_JOB_S)
    job = _lo("vd3", n=6)
    jobs.add(job)
    _cho_xong(job)
    truoc = job.events.qsize()
    assert truoc >= 7, f"phải có 6 khung tiến độ + 1 khung done, thấy {truoc}"
    jobs.get("vd3")
    assert job.events.qsize() == truoc, "chưa qua cửa sổ an toàn thì không được vét khung"

    monkeypatch.setattr(Jobs, "GIU_KHUNG_S", 0.0)
    jobs.get("vd3")
    assert job.events.qsize() == 0, "qua cửa sổ an toàn thì khung không ai đọc phải được bỏ"
    # …và job vẫn kể được kết cục của mình cho một người đọc tới muộn.
    assert job.state == "done" and jobs.get("vd3").public()["outputCount"] == 6


def test_vd4_tran_tuoi_bo_han_job_qua_han() -> None:
    jobs = _hang_doi(giu_giay=0.15)
    job = _lo("vd4")
    jobs.add(job)
    _cho_xong(job)
    assert jobs.get("vd4") is not None, "còn trong hạn thì phải còn"
    time.sleep(0.25)
    assert jobs.get("vd4") is None, "quá hạn thì phải rời sổ"
    # 404 ấy chính là đường app đã xử lý sẵn: `useStore` đọc nó thành «engine đã khởi động lại».


# ══════════════════════════════════════════════════════════════════════════════════════════
# VD-5 — KHÔNG ĐỤNG JOB ĐANG SỐNG
# ══════════════════════════════════════════════════════════════════════════════════════════
def test_vd5_khong_dung_job_dang_chay_hay_dang_xep_hang() -> None:
    van = threading.Event()

    def runner_cham(job: Job) -> None:
        van.wait(10)
        job.state = "done"

    jobs = Jobs(runner_cham, workers=1, name="test-song", giu_giay=0.05)
    dang_chay = _lo("song1")
    xep_hang = _lo("song2")
    jobs.add(dang_chay)
    time.sleep(0.15)               # job 1 đã chạy, và đã quá «hạn tuổi» nếu ai đó tính nhầm
    jobs.add(xep_hang)
    time.sleep(0.25)
    assert jobs.get("song1") is not None, "job ĐANG CHẠY không bao giờ được bỏ khỏi sổ"
    assert jobs.get("song2") is not None, "job ĐANG XẾP HÀNG không bao giờ được bỏ khỏi sổ"
    assert dang_chay.photos, "job đang chạy phải còn nguyên đầu vào của nó"
    van.set()
    _cho_xong(dang_chay)
    _cho_xong(xep_hang)


# ══════════════════════════════════════════════════════════════════════════════════════════
# VD-6 — ĐƯỜNG TĂNG PHẢI PHẲNG (đây là chính cái audit gọi tên)
# ══════════════════════════════════════════════════════════════════════════════════════════
def test_vd6_phien_dai_khong_phinh_vo_han() -> None:
    jobs = _hang_doi(giu_giay=0.3)
    for i in range(20):
        job = _lo(f"dai{i:02d}", n=2)
        jobs.add(job)
        _cho_xong(job)
        time.sleep(0.05)
    assert len(jobs._jobs) <= 10, f"sổ job phải phẳng, thấy {len(jobs._jobs)} job sau 20 lô"
    time.sleep(0.4)
    jobs.all()
    assert jobs._jobs == {}, "ngồi im đủ lâu thì sổ job phải về rỗng"


def test_vd7_giu_giay_0_giu_nguyen_hanh_vi_cu() -> None:
    """Hàng đợi nào KHÔNG khai trần tuổi thì không đổi một hành vi nào (tương thích ngược)."""
    jobs = _hang_doi()
    job = _lo("vd7")
    jobs.add(job)
    _cho_xong(job)
    time.sleep(0.2)
    assert jobs.get("vd7") is not None
    assert job.events.qsize() > 0, "không khai trần tuổi ⇒ không vét khung"


if __name__ == "__main__":                                     # chạy thẳng cũng được (§C-24)
    import pytest
    raise SystemExit(pytest.main([__file__, "-q"]))
