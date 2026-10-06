# -*- coding: utf-8 -*-
"""
GATE EN-09 (22/08/2026) — `session_for` dựng phiên ĐÚNG MỘT LẦN cho N request lạnh cùng ảnh
(single-flight), và không chặn ảnh khác trong lúc dựng.

VÌ SAO: bản cũ cố ý dựng phiên NGOÀI `_SESSION_LOCK` (giữ khoá 1,7–3,4 s là chặn cả tiến
trình) nên N request lạnh cùng ảnh là N lượt dựng song song, N−1 bản «thua đua» bị vứt —
đo 4 request demo_train_12 lạnh: 1 240–1 862 ms mỗi cái, N×~150 MB mask tạm. App hôm nay gửi
1 preview một lúc nên chưa lộ, nhưng /landmarks, /render-size, /reshape/region, /matte đều
qua `session_for` và bay cùng lúc khi mở ảnh.

Ba phép (đếm bằng cách bọc `Session.warm`, không sửa engine):
  1. 4 luồng `session_for` cùng ảnh lạnh → `warm` chạy ĐÚNG 1 lần, 4 luồng nhận CÙNG một
     object, `_pins` = 4 (mỗi luồng một ghim — hợp đồng cũ giữ nguyên).
  2. Trong lúc ảnh A đang dựng, `session_for(ảnh B)` KHÔNG bị chặn: B xong trước khi A xong
     (A bị làm chậm nhân tạo bằng cách bọc `warm` ngủ 1,5 s).
  3. Luồng dựng NÉM (ảnh hỏng) thì luồng chờ không treo: cả 3 luồng đều nhận ngoại lệ trong
     < 5 s và sổ `_DANG_DUNG` sạch.

Chạy:  engine/.venv/bin/python tests/test_session_singleflight.py   (~15 s)
"""
from __future__ import annotations

import sys
import tempfile
import threading
import time
from pathlib import Path

import cv2

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from retouch import pipeline  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "Demo" / "Ảnh Raw demo"


def _anh(tmp: Path, ten: str, src: str) -> Path:
    img = cv2.imread(str(RAW / src), cv2.IMREAD_REDUCED_COLOR_4)
    p = tmp / ten
    cv2.imwrite(str(p), img, [cv2.IMWRITE_JPEG_QUALITY, 92])
    return p


def main() -> int:
    tmp = Path(tempfile.mkdtemp(prefix="sf_"))
    a = _anh(tmp, "a.jpg", "demo_train_12.JPG")
    b = _anh(tmp, "b.jpg", "demo_train_13.JPG")
    pipeline.drop_sessions()

    warm_goc = pipeline.Session.warm
    dem = {"warm": 0}
    lock = threading.Lock()

    def warm_dem(self):
        with lock:
            dem["warm"] += 1
        return warm_goc(self)

    pipeline.Session.warm = warm_dem
    try:
        # ── 1 · 4 request lạnh cùng ảnh ─────────────────────────────────────────────────
        ket: list = [None] * 4
        tg: list = [0.0] * 4

        def _goi(i: int) -> None:
            t0 = time.perf_counter()
            ket[i] = pipeline.session_for(a)
            tg[i] = time.perf_counter() - t0

        ths = [threading.Thread(target=_goi, args=(i,)) for i in range(4)]
        t0 = time.perf_counter()
        for t in ths:
            t.start()
        for t in ths:
            t.join(timeout=60)
        wall = time.perf_counter() - t0
        assert all(k is not None for k in ket), "có luồng không trả phiên"
        print(f"1 · 4 request lạnh: warm {dem['warm']} lần, wall {wall * 1000:.0f} ms, "
              f"từng luồng {[round(x * 1000) for x in tg]} ms, cùng object: "
              f"{all(k is ket[0] for k in ket)}, pins {ket[0]._pins}")
        assert dem["warm"] == 1, f"dựng {dem['warm']} lần — single-flight chưa hoạt động"
        assert all(k is ket[0] for k in ket), "các luồng nhận phiên khác nhau"
        assert ket[0]._pins == 4, f"pins {ket[0]._pins} ≠ 4"
        for k in ket:
            k.unpin()

        # ── 2 · ảnh khác không bị chặn ──────────────────────────────────────────────────
        pipeline.drop_sessions()
        dem["warm"] = 0

        def warm_cham(self):
            if str(self.path) == str(a):
                time.sleep(1.5)
            return warm_dem(self)

        pipeline.Session.warm = warm_cham
        moc = {}

        def _a() -> None:
            pipeline.session_for(a).unpin()
            moc["a"] = time.perf_counter()

        def _b() -> None:
            time.sleep(0.2)                  # chắc chắn A đã vào pha dựng
            pipeline.session_for(b).unpin()
            moc["b"] = time.perf_counter()

        ta, tb = threading.Thread(target=_a), threading.Thread(target=_b)
        t0 = time.perf_counter()
        ta.start(); tb.start(); ta.join(60); tb.join(60)
        print(f"2 · A (ngủ 1,5 s) xong sau {(moc['a'] - t0) * 1000:.0f} ms, "
              f"B xong sau {(moc['b'] - t0) * 1000:.0f} ms")
        assert moc["b"] < moc["a"], "B chờ A — đang giữ khoá suốt lúc dựng"

        # ── 3 · luồng dựng ném: không ai treo, sổ sạch ──────────────────────────────────
        # Ép `warm` ném SAU 0,3 s (để hai luồng kia đã vào pha chờ event) — ảnh rách thật
        # ném ngay ở `Session.__init__` trước khi tới single-flight, không thử được đường chờ.
        pipeline.drop_sessions()

        def warm_nem(self):
            time.sleep(0.3)
            raise RuntimeError("giả vờ hỏng")

        pipeline.Session.warm = warm_nem
        loi: list = [None] * 3

        def _h(i: int) -> None:
            try:
                pipeline.session_for(a)
                loi[i] = "KHÔNG NÉM"
            except Exception as exc:  # noqa: BLE001
                loi[i] = type(exc).__name__

        ths = [threading.Thread(target=_h, args=(i,)) for i in range(3)]
        t0 = time.perf_counter()
        for t in ths:
            t.start()
        for t in ths:
            t.join(timeout=10)
        dt = time.perf_counter() - t0
        print(f"3 · ảnh hỏng, 3 luồng: {loi} sau {dt * 1000:.0f} ms, "
              f"_DANG_DUNG còn {len(pipeline._DANG_DUNG)} khoá")
        assert not any(t.is_alive() for t in ths), "có luồng treo"
        assert all(x == "RuntimeError" for x in loi), loi
        assert not pipeline._DANG_DUNG, "sổ single-flight còn rác"
        print("ĐẠT — single-flight dựng phiên")
        return 0
    finally:
        pipeline.Session.warm = warm_goc
        pipeline.drop_sessions()


if __name__ == "__main__":
    raise SystemExit(main())
