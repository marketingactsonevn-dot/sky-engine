# -*- coding: utf-8 -*-
"""
GATE EN-06 (22/08/2026) — Huỷ lô xuất phải có hiệu lực TRONG một ảnh, không chỉ giữa hai ảnh.

VÌ SAO: worker chỉ kiểm `job.cancel` ở đầu mỗi ảnh; `render_file` nhận cb chỉ để báo tiến độ.
Ảnh cận mặt 40–180 s (EN-01) đang chạy thì nút Huỷ trông như chết. Nay cb trả `False` = dừng,
`pipeline._bao` ném `Cancelled` ở ranh giới bước kế của `apply()`, worker bắt riêng: không ghi
file, không vào `skipped`, state «cancelled».

Ba phép:
  1. PIPELINE: `render_file` với cb trả False sau mốc «phân tích» → ném `Cancelled`, KHÔNG có
     file nào trong thư mục ra (kể cả `.part`), và thời gian từ lúc cb nói dừng tới lúc ném
     ≤ một bước (đo bằng đồng hồ — phải < toàn bộ lượt render ảnh đó).
  2. WORKER (`service._render_batch` thật, `Jobs` thật 1 luồng): job 2 ảnh, huỷ lúc ảnh 1 đang
     ở «chỉnh sửa» → state «cancelled», outputs rỗng, skipped rỗng, ảnh 2 không bao giờ chạy.
  3. ĐƯỜNG THÀNH CÔNG không đổi: cùng ảnh + preset, cb bình thường (trả None như mọi cb cũ) →
     ảnh ra TRÙNG BIT với `render_file` không cb — `progress` chỉ được gọi, không được đọc.

Ảnh thử: demo thu 1600 px (render ~2–4 s) để gate chạy nhanh; cơ chế không phụ thuộc khổ.

Chạy:  engine/.venv/bin/python tests/test_cancel_trong_anh.py   (~30 s)
"""
from __future__ import annotations

import hashlib
import os
import sys
import tempfile
import threading
import time
from pathlib import Path

import cv2

_ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(_ENGINE))
sys.path.insert(0, str(_ENGINE / "server"))

from retouch import pipeline  # noqa: E402
from server import service  # noqa: E402

ROOT = _ENGINE.parent
DEMO = ROOT / "Demo" / "Ảnh Raw demo" / "demo_train_13.JPG"
PARAMS = {
    "color": {"temperature": 8.0, "exposure": 0.15, "contrast": 12.0, "clarity": 8.0},
    "skin": {"freq_sep": 45.0, "texture": 15.0, "even": 40},
    "blemish": {"blemish_amount": 55.0},
    "wrinkle": {"forehead": 1, "eye_wrinkles": 5},
    "reshape": {"v_shape_l": 15.0, "v_shape_r": 15.0},
    "sharpen": {"amount": 30.0},
}


def _anh_thu(tmp: Path) -> Path:
    img = cv2.imread(str(DEMO), cv2.IMREAD_REDUCED_COLOR_4)
    h, w = img.shape[:2]
    k = 1600 / max(h, w)
    img = cv2.resize(img, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
    p = tmp / "thu.jpg"
    cv2.imwrite(str(p), img, [cv2.IMWRITE_JPEG_QUALITY, 95])
    return p


def main() -> int:
    if not DEMO.is_file():
        print(f"BỎ QUA: không có {DEMO}")
        return 0
    # Bài này chứng minh huỷ GIỮA ảnh đầu, trước khi ảnh thứ hai chạy. workers=1 chỉ
    # giới hạn số JOB; từ khi xuất ảnh song song, phải chốt cả số suất TRONG job.
    # Nếu không, ảnh thứ hai có thể xong trước tick ảnh đầu và làm phép này đỏ ngẫu nhiên.
    os.environ["RETOUCH_XUAT_SONG_SONG"] = "1"
    tmp = Path(tempfile.mkdtemp(prefix="cancel_"))
    src = _anh_thu(tmp)
    photo = {"path": str(src), "params": PARAMS}

    # ── 0 · mốc thời gian một lượt đầy đủ (mẫu số của phép 1) ──────────────────────────────
    out_full = tmp / "full"
    t0 = time.perf_counter()
    r = pipeline.render_file(photo, {"outputDir": str(out_full), "format": "png"})
    t_full = time.perf_counter() - t0
    sha_khong_cb = hashlib.sha256(Path(r["output"]).read_bytes()).hexdigest()
    print(f"0 · lượt đầy đủ {t_full:.2f} s")

    # ── 1 · pipeline: cb nói dừng ngay khi thấy «chỉnh sửa» ─────────────────────────────────
    out1 = tmp / "huy"
    moc = {"t_dung": None, "thay": []}

    def cb_huy(frac: float, giai_doan: str):
        moc["thay"].append(giai_doan)
        # Dừng ở tick «chỉnh sửa» THỨ BA — tức giữa chừng `apply()`, sau vài bước đã chạy
        # thật, không phải ngay cửa vào.
        if moc["thay"].count("chỉnh sửa") >= 3:
            if moc["t_dung"] is None:
                moc["t_dung"] = time.perf_counter()
            return False
        return None

    t0 = time.perf_counter()
    try:
        pipeline.render_file(photo, {"outputDir": str(out1), "format": "png"}, cb=cb_huy)
        raise AssertionError("không ném Cancelled")
    except pipeline.Cancelled as exc:
        t_nem = time.perf_counter()
        ly_do = str(exc)
    assert moc["t_dung"] is not None, f"không thấy mốc «chỉnh sửa»: {moc['thay']}"
    dap_ung = t_nem - moc["t_dung"]
    con_lai = sorted(out1.glob("*")) if out1.exists() else []
    print(f"1 · Cancelled ({ly_do}) sau {dap_ung * 1000:.0f} ms kể từ lời dừng; "
          f"cả lượt {t_nem - t0:.2f} s / đầy đủ {t_full:.2f} s; file trong thư mục ra: {len(con_lai)}")
    assert not con_lai, f"đã ghi file dù huỷ: {con_lai}"
    assert dap_ung < 0.5 * t_full, "huỷ đáp ứng chậm hơn nửa lượt render — cb không được kiểm trong apply"

    # ── 2 · worker thật: huỷ lúc ảnh 1 đang «chỉnh sửa» ─────────────────────────────────────
    out2 = tmp / "job"
    jobs = service.Jobs(service._render_batch, workers=1, name="test-cancel")
    job = service.Job(id="j1", photos=[dict(photo), dict(photo)],
                      settings={"outputDir": str(out2), "format": "png"}, total=2)
    bat = threading.Event()

    def _doi_roi_huy() -> None:
        # Chờ đúng tick «chỉnh sửa» của ảnh 0 rồi bấm Huỷ — như người dùng nhìn thanh.
        while True:
            ev = job.events.get(timeout=60)
            if ev.get("type") == "progress" and ev.get("phase") == "tick" \
                    and ev.get("stage") == "chỉnh sửa" and ev.get("index") == 0:
                jobs.cancel("j1")
                bat.set()
                return
            if ev.get("type") == "done":
                return

    th = threading.Thread(target=_doi_roi_huy, daemon=True)
    th.start()
    jobs.add(job)
    th.join(timeout=90)
    assert bat.is_set(), "không thấy tick «chỉnh sửa» của ảnh 0"
    t0 = time.perf_counter()
    while job.state not in ("done", "failed", "cancelled") and time.perf_counter() - t0 < 60:
        time.sleep(0.05)
    t_ket = time.perf_counter() - t0
    ra = sorted(out2.glob("*")) if out2.exists() else []
    print(f"2 · worker: state={job.state} sau {t_ket * 1000:.0f} ms, outputs={len(job.outputs)}, "
          f"skipped={len(job.skipped)}, file ra={len(ra)}")
    assert job.state == "cancelled", job.state
    assert not job.outputs and not job.skipped and not ra

    # ── 3 · đường thành công trùng bit dù có cb (progress chỉ được gọi) ─────────────────────
    out3 = tmp / "cb"
    dem = [0]

    def cb_thuong(frac: float, giai_doan: str) -> None:
        dem[0] += 1

    r3 = pipeline.render_file(photo, {"outputDir": str(out3), "format": "png"}, cb=cb_thuong)
    sha_cb = hashlib.sha256(Path(r3["output"]).read_bytes()).hexdigest()
    print(f"3 · có cb ({dem[0]} tick) sha {sha_cb[:16]} · không cb sha {sha_khong_cb[:16]}")
    assert sha_cb == sha_khong_cb, "cb làm đổi ảnh xuất"
    assert dem[0] >= 8, f"quá ít tick ({dem[0]}) — progress chưa cắm vào apply"
    print("ĐẠT — huỷ có hiệu lực trong ảnh, đường thành công trùng bit")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
