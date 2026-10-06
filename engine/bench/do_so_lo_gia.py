#!/usr/bin/env python3
"""
GIÁ của sổ lô xuất bền (HM-KT-05, 24/09) trên đường nóng xuất ảnh.

    engine/.venv/bin/python engine/bench/do_so_lo_gia.py [--dir /Volumes/<ổ>/tmp] [--lap 9]

Ba con số, đo trên ổ thật (ép đĩa F_FULLFSYNC thật, không giả):
    ① mở sổ lúc `POST /jobs` — JSON đóng băng của lô 500 ảnh × params THẬT (`RetouchParams`
       mặc định → dict, cộng một bản «nặng» có 40 nét vá + 20 nét cọ mỗi ảnh)
    ② một dòng nhật ký («giu» / «xong») — trả mỗi file ghi + mỗi ảnh xong
    ③ `GET /jobs/do-dang` — liệt kê một lô 500 ảnh × 5 kênh (2 500 file kiểm SOI/EOI)
Trung vị `--lap` lượt. Mẫu số để so: một ảnh xuất ~5 s (5 kênh, khổ gốc, máy rảnh — WS-RETOUCH).
"""
from __future__ import annotations

import argparse
import dataclasses
import json
import statistics
import sys
import tempfile
import time
from pathlib import Path

ENGINE = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ENGINE), str(ENGINE / "server")]

import cv2  # noqa: E402
import numpy as np  # noqa: E402

import so_lo_xuat  # noqa: E402
from retouch.params import RetouchParams  # noqa: E402


def trung_vi_ms(f, lap: int) -> float:
    ts = []
    for _ in range(lap):
        t0 = time.perf_counter()
        f()
        ts.append((time.perf_counter() - t0) * 1000)
    return round(statistics.median(ts), 2)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=None)
    ap.add_argument("--lap", type=int, default=9)
    a = ap.parse_args()
    goc = Path(tempfile.mkdtemp(prefix="so-lo-gia-", dir=a.dir))
    p = dataclasses.asdict(RetouchParams())     # ĐỦ mọi nhóm, như `toPlainParams` của app gửi
    nang = {**p, "heal": {"strokes": [{"x": [i * 1.0] * 24, "y": [i * 2.0] * 24, "r": 12.0,
                                       "mode": "quick"} for i in range(40)]},
            "brush": {"strokes": [{"pts": [[i, i]] * 30, "size": 40} for i in range(20)]}}
    ra: dict = {"thuMuc": str(goc)}
    for ten, params in (("mac-dinh", p), ("nang", nang)):
        photos = [{"path": f"/Anh/IMG_{i:04d}.jpg", "params": params, "outName": f"IMG_{i:04d}"}
                  for i in range(500)]
        st = {"outputDir": "/Out", "format": "jpg", "quality": 92,
              "kenh": [{"id": f"k{k}", "thuMucCon": f"K{k}", "format": "jpg"} for k in range(5)]}
        co = len(so_lo_xuat._json_gon({"photos": photos, "settings": st}))
        dem = [0]

        def mo():
            dem[0] += 1
            so = so_lo_xuat.SoLo.mo(goc, f"{dem[0]:012x}", photos, st)
            so.dong()
        ra[f"moSo_{ten}"] = {"kB": round(co / 1024), "ms": trung_vi_ms(mo, a.lap)}
    so = so_lo_xuat.SoLo.mo(goc, "aaaaaaaaaaaa", [{"path": "/a"}], {})
    ra["motDongNhatKy_ms"] = trung_vi_ms(lambda: so.giu(0, "/Out/K0/IMG_0000.jpg"), max(a.lap, 30))
    so.dong()
    # ③ lô 500 ảnh × 5 kênh, mọi ảnh «xong» với file JPEG thật trên đĩa
    out = goc / "out"
    jpeg = cv2.imencode(".jpg", np.full((8, 8, 3), 128, np.uint8))[1].tobytes()
    photos = [{"path": str(goc / "nguon.jpg"), "params": {}} for _ in range(500)]
    (goc / "nguon.jpg").write_bytes(jpeg)
    so = so_lo_xuat.SoLo.mo(goc, "bbbbbbbbbbbb", photos, {"outputDir": str(out)},
                            bat_dau=time.time() - 10)
    for i in range(499):                        # ảnh cuối CHƯA xong ⇒ lô còn là lô dở
        ds = []
        for k in range(5):
            d = out / f"K{k}"
            d.mkdir(parents=True, exist_ok=True)
            f = d / f"IMG_{i:04d}.jpg"
            f.write_bytes(jpeg)
            ds.append(str(f))
        so._ghi({"i": i, "xong": ds})           # cùng đường ghi, không ép từng dòng cho nhanh bàn
    so._fd = None                               # «chết»: không đóng sổ
    import json as _j
    p_lo = goc / "xuat" / "lo-bbbbbbbbbbbb.json"
    d = _j.loads(p_lo.read_bytes())
    d["pid"] = 999_999
    p_lo.write_bytes(_j.dumps(d).encode())
    ra["lietKe_500x5_ms"] = trung_vi_ms(lambda: so_lo_xuat.liet_ke(goc), 5)
    print(json.dumps(ra, ensure_ascii=False, indent=1))
    import shutil
    shutil.rmtree(goc, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
